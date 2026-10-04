import { useEffect, useState } from 'react'
import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, RotateCcw, Save } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { ApiError } from '../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { queryKeys } from '../lib/query/query-keys'
import { usePermission } from '../features/auth/hooks/use-permission'
import {
  getSyncConfig,
  processSyncConfig,
  saveSyncConfigDraft,
} from '../features/sync-config/api/sync-config-api'
import { UnexpectedSyncConfigResponseError } from '../features/sync-config/sync-config-errors'
import { DraftStateBanner } from '../features/sync-config/components/DraftStateBanner'
import { GiftTypesSection } from '../features/sync-config/components/GiftTypesSection'
import { NarrowingWarning } from '../features/sync-config/components/NarrowingWarning'
import { ProcessConfirmModal } from '../features/sync-config/components/ProcessConfirmModal'
import { SyncDimensionField } from '../features/sync-config/components/SyncDimensionField'
import { SyncStatusPanel } from '../features/sync-config/components/SyncStatusPanel'
import { UnappliedBaselineNote } from '../features/sync-config/components/UnappliedBaselineNote'
import { WideningWarning } from '../features/sync-config/components/WideningWarning'
import { useOptionNames } from '../features/sync-config/hooks/use-option-names'
import {
  loadLocalEdit,
  storeLocalEdit,
  type LocalEdit,
} from '../features/sync-config/local-edit-storage'
import { DIMENSION_LABELS, type DimensionNames } from '../features/sync-config/sync-config-labels'
import {
  addId,
  deriveScreenStatus,
  documentsEqual,
  findNarrowing,
  findWidening,
  pushInFlightOf,
  removeId,
  serverDraftDocument,
  serverMatches,
  type ExpectedServerState,
  type ListDimension,
  type PendingWatch,
} from '../features/sync-config/sync-config-state'
import type {
  SyncConfigView,
  SyncFilterDocument,
} from '../features/sync-config/types/sync-config.types'

/**
 * Intervalo do polling enquanto o push está pendente: rápido no começo (o
 * caso normal resolve em segundos) e mais espaçado depois — a espera longa é
 * justamente quando o gav-tse está com problema, e cada leitura também o
 * consulta. Por tempo de observação nesta tela.
 */
function pendingPollInterval(watchedForMs: number): number {
  if (watchedForMs < 60_000) return 5_000
  if (watchedForMs < 5 * 60_000) return 15_000
  return 30_000
}

/**
 * Uma escrita que falhou sem recusa 4xx (rede, 5xx, resposta ilegível): o
 * servidor pode já tê-la aplicado. A mesma regra para a mensagem e para
 * recarregar a tela.
 */
function isUncertainWriteError(err: unknown): boolean {
  return !(err instanceof ApiError) || err.isNetworkError || err.isServerError
}

/**
 * A frase de um erro desta tela: escrita de resultado incerto e resposta
 * fora do formato conhecido têm a sua; o resto segue `describeApiError` com
 * o 403 de superadmin e o que cada operação acrescentar.
 */
function describeSyncConfigError(
  err: unknown,
  fallback: string,
  byStatus: Partial<Record<number, string>> = {},
  /** O erro veio de uma ESCRITA: sem recusa 4xx, o servidor pode já tê-la aplicado. */
  afterWrite = false,
): string {
  if (afterWrite && isUncertainWriteError(err)) {
    return 'Não foi possível confirmar o resultado — a alteração pode ter sido aplicada. A tela foi recarregada: confira antes de repetir.'
  }
  if (err instanceof UnexpectedSyncConfigResponseError) {
    return 'A API respondeu num formato que esta tela não reconhece. Nada foi alterado.'
  }
  return describeApiError(err, {
    byCode: COMMON_API_ERROR_MESSAGES,
    byStatus: {
      403: 'Somente superadmin Pagana pode gerenciar a configuração global de sincronização.',
      ...byStatus,
    },
    fallback,
  })
}

/** A releitura que antecede uma escrita falhou: nada foi gravado. */
class PreReadError extends Error {
  constructor(cause: unknown) {
    super('Falha ao reler a configuração antes de gravar', { cause })
  }
}

/** O servidor já não é o que a escrita supunha (ver `serverMatches`). */
class ConfigChangedError extends Error {
  readonly view: SyncConfigView

  constructor(view: SyncConfigView) {
    super('A configuração mudou no servidor')
    this.view = view
  }
}

const CONFIG_CHANGED_TITLE = 'O rascunho mudou'

/** A gravação do publicado como rascunho, que prepara o reenvio, falhou: nada foi processado. */
class RetryPrepareError extends Error {
  constructor(cause: unknown) {
    super('Falha ao preparar o reenvio', { cause })
  }
}

/** O que o "Salvar" grava: a edição local, ou o filtro vazio explícito do estado vazio. */
interface SaveRequest {
  edit: LocalEdit
  /** Sem edição local: é o "salvar o filtro vazio (tudo)" do estado vazio. */
  explicitEmpty: boolean
}

/** O que o operador conferiu ao abrir a confirmação. */
interface ConfirmBaseline extends ExpectedServerState {
  publishedVersion: number | null
}

/** O que o "Processar" dispara: o rascunho salvo, ou o reenvio da versão publicada. */
interface ProcessRequest {
  /** O documento publicado a regravar como rascunho antes do POST; `null` = rascunho salvo. */
  retryDocument: SyncFilterDocument | null
  /** A versão publicada antes do POST: a resposta tem de trazer uma mais nova. */
  previousVersion: number | null
}

/**
 * Configuração GLOBAL de sincronização (PP-235): quais empresas, unidades,
 * parceiros e tipos de brinde do TSE entram no Elo. Só superadmin Pagana —
 * a rota e o menu são escondidos para os demais (ver `routes.tsx`).
 *
 * Fluxo rascunho → processar: editar só muda a tela; "Salvar rascunho"
 * grava sem aplicar nada; "Processar configuração" (com confirmação)
 * publica e empurra ao gav-tse.
 */
export function SyncConfig() {
  const queryClient = useQueryClient()
  const { user } = usePermission()
  const userId = user?.id ?? 'anonymous'
  // `null` = nenhuma edição local: a tela mostra o rascunho do servidor.
  const [local, setLocal] = useState<LocalEdit | null>(() => loadLocalEdit(userId))
  // A edição é POR usuário: se a sessão trocar de usuário com a tela aberta,
  // a do anterior não pode ser gravada (nem mostrada) como a do novo.
  const [localOwner, setLocalOwner] = useState(userId)
  if (localOwner !== userId) {
    setLocalOwner(userId)
    setLocal(loadLocalEdit(userId))
  }
  // O que o operador conferiu ao abrir a confirmação; `null` = fechada.
  const [confirmBaseline, setConfirmBaseline] = useState<ConfirmBaseline | null>(null)
  const [isCheckingDraft, setIsCheckingDraft] = useState(false)
  // Só o "Atualizar status" manual gira o botão; o polling não.
  const [isManualRefresh, setIsManualRefresh] = useState(false)
  // Desde quando esta tela vê o push atual pendente (relógio do navegador).
  // No cache da consulta, sem expirar (`gcTime: Infinity`), e não em estado
  // do componente: sair e voltar à tela não recomeça a contagem de travado.
  const { data: pendingWatch = null } = useQuery<PendingWatch | null>({
    queryKey: queryKeys.syncConfig.pendingWatch(),
    queryFn: skipToken,
    gcTime: Infinity,
  })

  const configQuery = useQuery({
    queryKey: queryKeys.syncConfig.detail(),
    queryFn: getSyncConfig,
    // Polling só enquanto o push está pendente e ainda não travou.
    // O instante de observação inclui as tentativas que FALHARAM: com a API
    // fora, o corte de travado continua correndo e o polling termina.
    refetchInterval: (query) => {
      const data = query.state.data
      const observed = Math.max(query.state.dataUpdatedAt, query.state.errorUpdatedAt)
      if (!pushInFlightOf(data, observed, pendingWatch).inFlight) return false
      // Callback do TanStack, fora do render: ler o relógio aqui é seguro.
      return pendingPollInterval(pendingWatch ? Date.now() - pendingWatch.since : 0)
    },
  })
  const view = configQuery.data
  const observedAt = Math.max(configQuery.dataUpdatedAt, configQuery.errorUpdatedAt)

  // Uma edição guardada (ou deixada para trás) que é igual ao rascunho do
  // servidor não tem o que salvar: volta a acompanhar o servidor. Só com os
  // dados carregados — antes disso o "rascunho do servidor" é o vazio.
  const localMatchesServer =
    local !== null &&
    view !== undefined &&
    documentsEqual(local.document, serverDraftDocument(view))
  if (localMatchesServer) setLocal(null)

  // Quando `local` casa com o servidor os dois documentos são iguais: tanto faz qual.
  const working = local?.document ?? serverDraftDocument(view)
  const status = deriveScreenStatus(view, working, observedAt, pendingWatch)
  const { state, issues, pushStatus, canProcess, canRetryPush } = status

  // Um push pendente novo (outra versão) reinicia a contagem; nenhum a zera.
  const currentPendingKey = status.pendingKey
  const pendingFirstSeenAt = configQuery.dataUpdatedAt
  useEffect(() => {
    if ((pendingWatch?.key ?? null) === currentPendingKey) return
    const next: PendingWatch | null = currentPendingKey
      ? { key: currentPendingKey, since: pendingFirstSeenAt }
      : null
    queryClient.setQueryData(queryKeys.syncConfig.pendingWatch(), next)
  }, [currentPendingKey, pendingWatch?.key, pendingFirstSeenAt, queryClient])
  const published = view?.published?.document
  const narrowings = findNarrowing(published, working)
  const widenings = findWidening(published, working)
  const issueKinds = new Set(issues.map((issue) => issue.kind))

  // Nomes resolvidos aqui, uma vez, e repassados a todas as seções e avisos.
  // Incluem os ids da versão PUBLICADA: os avisos de estreitamento nomeiam
  // justamente o que está saindo da tela.
  const names: DimensionNames = {
    tenants: useOptionNames('tenants', [...working.tenants, ...(published?.tenants ?? [])]),
    units: useOptionNames('units', [...working.units, ...(published?.units ?? [])]),
    partners: useOptionNames('partners', [
      ...working.partners,
      ...Object.keys(working.giftTypes),
      ...(published?.partners ?? []),
      ...Object.keys(published?.giftTypes ?? {}),
    ]),
  }

  // A edição pendente acompanha o armazenamento da aba (ver `local-edit-storage`).
  useEffect(() => {
    // Só grava a edição de quem a fez (o ajuste acima recarrega na troca).
    if (localOwner === userId) storeLocalEdit(userId, local)
  }, [userId, localOwner, local])

  // Fechar a aba com alterações não salvas as perderia sem aviso.
  useEffect(() => {
    if (state !== 'unsaved') return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Navegadores mais antigos (Safari, Chrome < 119) só perguntam com isto.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [state])

  /**
   * Grava no cache a resposta de uma escrita. Antes, cancela a leitura em
   * voo (o polling do status): uma resposta pedida ANTES da escrita que
   * chegasse depois sobrescreveria o resultado com o estado antigo.
   */
  async function storeView(updated: SyncConfigView) {
    await queryClient.cancelQueries({ queryKey: queryKeys.syncConfig.detail() })
    queryClient.setQueryData(queryKeys.syncConfig.detail(), updated)
  }

  const saveMutation = useMutation({
    // O PATCH não carrega pré-condição (o PP-234 não define uma): se o
    // rascunho do servidor já não é a base desta edição, outro superadmin
    // salvou no meio — não sobrescrever às cegas.
    mutationFn: async ({ edit }: SaveRequest) => {
      let fresh: SyncConfigView
      try {
        fresh = await getSyncConfig()
      } catch (cause) {
        throw new PreReadError(cause)
      }
      if (!serverMatches(fresh, { draft: edit.base })) throw new ConfigChangedError(fresh)
      return saveSyncConfigDraft(edit.document)
    },
    onSuccess: async (updated) => {
      await storeView(updated)
      setLocal(null)
      notify.success(
        'Rascunho salvo',
        'Nada foi aplicado em produção. Use "Processar configuração" para publicar.',
      )
    },
    onError: async (err, { edit, explicitEmpty }) => {
      if (err instanceof ConfigChangedError) {
        await storeView(err.view)
        // O servidor já tem exatamente isto (ex.: um salvar anterior chegou,
        // mas a resposta se perdeu): não há conflito a relatar.
        if (documentsEqual(serverDraftDocument(err.view), edit.document)) {
          setLocal(null)
          notify.success('Rascunho já salvo', 'O rascunho do servidor já é esta configuração.')
          return
        }
        if (explicitEmpty) {
          notify.warning(
            CONFIG_CHANGED_TITLE,
            'Outro superadmin salvou um rascunho antes. Nada foi gravado; a tela mostra o rascunho atual.',
          )
          return
        }
        // A nova base é o rascunho atual: salvar de novo é sobrescrevê-lo de
        // propósito. Se o outro salvou exatamente isto, não há o que salvar.
        const current = serverDraftDocument(err.view)
        setLocal((prev) =>
          prev && !documentsEqual(prev.document, current) ? { ...prev, base: current } : null,
        )
        notify.warning(
          CONFIG_CHANGED_TITLE,
          'Outro superadmin salvou um rascunho enquanto você editava. Suas alterações NÃO foram salvas: descarte-as para ver o rascunho atual, ou salve de novo para sobrescrevê-lo.',
        )
        return
      }
      if (err instanceof PreReadError) {
        notify.error(
          'Erro ao salvar',
          describeSyncConfigError(
            err.cause,
            'Não foi possível conferir o rascunho atual antes de salvar. Nada foi gravado.',
          ),
        )
        return
      }
      const invalid = 'O servidor recusou o formato da configuração. Revise os itens escolhidos.'
      // Rede/5xx ou resposta ilegível: a gravação pode ter chegado. A tela
      // relê; um novo "Salvar" reconhece o rascunho já gravado (acima).
      const afterWrite = isUncertainWriteError(err)
      if (afterWrite) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.detail() })
      }
      notify.error(
        'Erro ao salvar',
        describeSyncConfigError(
          err,
          'Não foi possível salvar o rascunho.',
          { 400: invalid, 422: invalid },
          afterWrite,
        ),
      )
    },
  })

  const processMutation = useMutation({
    /**
     * Reenvio (`retryDocument`): o POST publica o rascunho SALVO, então o
     * publicado é gravado como rascunho e processado. A conferência do
     * servidor já foi feita em `confirmStillProcessable`, imediatamente antes.
     */
    mutationFn: async ({ retryDocument }: ProcessRequest) => {
      if (retryDocument) {
        try {
          await saveSyncConfigDraft(retryDocument)
        } catch (cause) {
          throw new RetryPrepareError(cause)
        }
      }
      return processSyncConfig()
    },
    onSuccess: async (updated, request) => {
      await storeView(updated)
      setConfirmBaseline(null)
      // Sem versão nova na resposta, nada foi publicado — não anunciar sucesso.
      const publishedVersion = updated.published?.version ?? null
      const isNewVersion =
        publishedVersion !== null &&
        (request.previousVersion === null || publishedVersion > request.previousVersion)
      if (!isNewVersion) {
        notify.warning(
          'Nenhuma versão nova publicada',
          'O servidor respondeu sem publicar uma versão nova. Confira o painel de status.',
        )
        return
      }
      notify.success(
        'Processamento iniciado',
        `Versão v${publishedVersion} publicada. O envio ao gav-tse está em andamento: acompanhe no painel de status.`,
      )
    },
    onError: (err) => {
      setConfirmBaseline(null)
      // O que quer que tenha dado errado, a tela volta a mostrar o estado real.
      void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.detail() })
      if (err instanceof RetryPrepareError) {
        notify.error(
          'Erro ao reenviar',
          describeSyncConfigError(
            err.cause,
            'Não foi possível preparar o reenvio (gravar a versão publicada como rascunho). Nada foi publicado.',
            {},
            err.cause instanceof UnexpectedSyncConfigResponseError,
          ),
        )
        return
      }
      // Só uma recusa 4xx garante que nada foi publicado. Rede/5xx podem ter
      // chegado depois do commit: dizer "nada foi publicado" convidaria a
      // processar de novo por cima de uma versão que existe.
      if (isUncertainWriteError(err) && !(err instanceof UnexpectedSyncConfigResponseError)) {
        notify.error(
          'Resultado incerto',
          'Não foi possível confirmar o processamento: a versão pode ter sido publicada. A tela foi recarregada — confira o painel de status antes de repetir.',
        )
        return
      }
      notify.error(
        'Erro ao processar',
        describeSyncConfigError(
          err,
          'Não foi possível processar a configuração. Nada foi publicado.',
          {
            422: 'O rascunho foi recusado pela validação do gav-tse e nada foi publicado. Revise, salve e processe de novo.',
            // Para quando o backend recusar um rascunho trocado (pré-condição).
            409: 'A configuração mudou enquanto você processava e nada foi publicado. A tela foi atualizada: confira e processe de novo.',
          },
          err instanceof UnexpectedSyncConfigResponseError,
        ),
      )
    },
  })

  const isBusy = saveMutation.isPending || processMutation.isPending || isCheckingDraft

  function edit(next: SyncFilterDocument) {
    const server = serverDraftDocument(view)
    // Edições que se anulam voltam a acompanhar o servidor: um `local` igual
    // ao rascunho ficaria preso a ele mesmo depois de o servidor mudar.
    if (documentsEqual(next, server)) {
      setLocal(null)
      return
    }
    setLocal((prev) => ({ document: next, base: prev?.base ?? server }))
  }

  function editList(dimension: ListDimension, action: 'add' | 'remove', id: string) {
    edit(action === 'add' ? addId(working, dimension, id) : removeId(working, dimension, id))
  }

  /**
   * O POST processa o rascunho que o SERVIDOR tem, e não manda nada que
   * permita a ele recusar um rascunho trocado (o PP-234 não define uma
   * pré-condição; é o conserto de verdade, no backend). Até lá, a tela relê
   * antes de abrir a confirmação E antes de disparar: se o rascunho ou a
   * versão publicada mudaram, ou já não há o que processar, nada é enviado.
   */
  async function confirmStillProcessable(
    expected: ConfirmBaseline,
  ): Promise<ProcessRequest | null> {
    // Leitura DIRETA, fora da consulta: um `refetch` cancelado por outro
    // (polling, "Atualizar status") resolveria com o cache antigo, e a
    // conferência passaria contra os mesmos dados de que saiu a base.
    let fresh: SyncConfigView
    try {
      fresh = await getSyncConfig()
    } catch (err) {
      notify.error(
        'Erro ao processar',
        describeSyncConfigError(
          err,
          'Não foi possível conferir o rascunho atual. Nada foi publicado.',
        ),
      )
      return null
    }
    await storeView(fresh)
    if (!serverMatches(fresh, expected)) {
      notify.warning(
        CONFIG_CHANGED_TITLE,
        'Outro superadmin alterou o rascunho ou processou uma versão. Confira a tela antes de processar.',
      )
      return null
    }
    const freshStatus = deriveScreenStatus(
      fresh,
      serverDraftDocument(fresh),
      Date.now(),
      pendingWatch,
    )
    if (!freshStatus.canProcess) {
      notify.warning(
        'Nada a processar',
        freshStatus.issues.length > 0
          ? 'O rascunho salvo tem problemas apontados na tela. Corrija, salve e processe de novo.'
          : freshStatus.pushInFlight
            ? 'O envio da versão anterior ainda está a caminho. Aguarde o resultado no painel de status.'
            : freshStatus.state === 'processed'
              ? 'Esta configuração já foi processada, talvez por outro superadmin. Confira o painel de status.'
              : 'Não há o que processar agora. Confira o rascunho e o painel de status.',
      )
      return null
    }
    return {
      retryDocument: freshStatus.canRetryPush ? (fresh.published?.document ?? null) : null,
      previousVersion: fresh.published?.version ?? null,
    }
  }

  async function refreshManually() {
    setIsManualRefresh(true)
    const result = await configQuery.refetch()
    setIsManualRefresh(false)
    if (result.isError) {
      notify.error(
        'Não foi possível atualizar',
        describeSyncConfigError(
          result.error,
          'O status mostrado pode estar desatualizado. Tente de novo em instantes.',
        ),
      )
    }
  }

  /**
   * Segura a tela ocupada do clique até o fim da conferência (e do disparo):
   * soltá-la antes deixaria um segundo clique disparar um segundo POST.
   */
  async function whileChecking(task: () => Promise<void>) {
    if (isCheckingDraft || processMutation.isPending) return
    setIsCheckingDraft(true)
    try {
      await task()
    } finally {
      setIsCheckingDraft(false)
    }
  }

  function requestProcess() {
    const baseline: ConfirmBaseline = {
      draft: serverDraftDocument(view),
      publishedVersion: view?.published?.version ?? null,
    }
    return whileChecking(async () => {
      if (await confirmStillProcessable(baseline)) setConfirmBaseline(baseline)
    })
  }

  /** Confere contra o que o operador VIU ao abrir a confirmação, não contra o render atual. */
  function confirmProcess() {
    const baseline = confirmBaseline
    if (!baseline) return
    return whileChecking(async () => {
      const request = await confirmStillProcessable(baseline)
      if (!request) {
        setConfirmBaseline(null)
        return
      }
      // `mutateAsync` dentro da guarda: a tela só é liberada quando o POST
      // terminou — com `mutate`, haveria um quadro com a guarda solta e o
      // `isPending` ainda não aplicado, e um segundo clique passaria. Os
      // avisos de sucesso/erro ficam com os callbacks da mutação.
      await processMutation.mutateAsync(request).catch(() => {})
    })
  }

  /** Por que o "Processar" está (ou não) disponível, em uma frase. */
  function processHint(): string {
    if (state === 'unsaved') return 'Salve o rascunho antes de processar.'
    if (state === 'empty') {
      return 'Nada salvo ainda. Salvar agora grava o filtro vazio (tudo sincroniza) como rascunho.'
    }
    if (issues.length > 0) return 'Corrija os problemas apontados antes de processar.'
    if (state === 'saved' && status.pushInFlight) {
      return 'O envio da versão anterior ainda está a caminho: aguarde o resultado antes de processar outra.'
    }
    if (state === 'processed' && status.pushRejected) {
      return 'O gav-tse recusou esta versão: corrija o rascunho, salve e processe uma versão nova.'
    }
    if (canRetryPush) {
      return 'O envio da versão publicada não foi aplicado: processe novamente para repetir.'
    }
    if (canProcess) return 'O rascunho salvo está pronto para ser processado.'
    return 'Nada a processar: a configuração salva já é a versão publicada.'
  }

  if (configQuery.isPending) {
    return <p className="text-sm font-bold text-text-muted">Carregando configuração...</p>
  }

  // Só o erro da PRIMEIRA carga troca a tela: uma recarga em segundo plano
  // que falha (o polling do status) mantém os dados e as edições na tela.
  if (configQuery.isError && !view) {
    return (
      <div className="rounded-3xl border border-red-200 bg-red-500/5 p-6 space-y-3">
        <p className="text-sm font-bold text-red-500">
          {describeSyncConfigError(
            configQuery.error,
            'Não foi possível carregar a configuração de sincronização.',
          )}
        </p>
        <button
          type="button"
          onClick={() => void configQuery.refetch()}
          className="text-sm font-bold text-primary hover:underline cursor-pointer"
        >
          Tentar novamente
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
          Configuração global de sincronização
        </h1>
        <p className="mt-1 text-sm md:text-base font-medium text-text-muted">
          Quais empresas, unidades, parceiros e tipos de brinde do TSE entram no Elo. Lista vazia
          significa “todos”.
        </p>
      </div>

      <DraftStateBanner view={view} status={status} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <SyncDimensionField
            dimension="tenants"
            title={DIMENSION_LABELS.tenants}
            description="Empresas (tenants do TSE) cujos dados sincronizam."
            allLabel="Sem restrição: todas as empresas sincronizam."
            placeholder="Buscar empresa pelo nome..."
            ids={working.tenants}
            names={names.tenants}
            onAdd={(id) => editList('tenants', 'add', id)}
            onRemove={(id) => editList('tenants', 'remove', id)}
            disabled={isBusy}
          />
          <SyncDimensionField
            dimension="units"
            title={DIMENSION_LABELS.units}
            description="Salas de vendas. Não alcança brindes PJ, que não têm unidade — para esses, restrinja por empresa."
            allLabel="Sem restrição: todas as unidades sincronizam."
            placeholder="Buscar unidade pelo nome..."
            ids={working.units}
            names={names.units}
            onAdd={(id) => editList('units', 'add', id)}
            onRemove={(id) => editList('units', 'remove', id)}
            disabled={isBusy}
          />
          <SyncDimensionField
            dimension="partners"
            title={DIMENSION_LABELS.partners}
            description="Fornecedores cujos brindes sincronizam."
            allLabel="Sem restrição: todos os parceiros sincronizam."
            placeholder="Buscar parceiro pelo nome..."
            ids={working.partners}
            names={names.partners}
            onAdd={(id) => editList('partners', 'add', id)}
            onRemove={(id) => editList('partners', 'remove', id)}
            disabled={isBusy}
          />
          <GiftTypesSection
            document={working}
            partnerNames={names.partners}
            onChange={edit}
            disabled={isBusy}
          />
        </div>

        <div className="space-y-6">
          <SyncStatusPanel
            view={view}
            status={status}
            staleSince={
              configQuery.isError && configQuery.dataUpdatedAt > 0
                ? new Date(configQuery.dataUpdatedAt).toISOString()
                : null
            }
            onRefresh={() => void refreshManually()}
            isRefreshing={isManualRefresh || isCheckingDraft}
          />
        </div>
      </div>

      <NarrowingWarning narrowings={narrowings} names={names} />
      <WideningWarning widenings={widenings} partnerNames={names.partners} />
      {state !== 'processed' && <UnappliedBaselineNote view={view} pushStatus={pushStatus} />}

      {issueKinds.size > 0 && (
        <div role="alert" aria-label="Problemas na configuração" className="space-y-1">
          {issueKinds.has('emptyGiftTypes') && (
            <p className="text-sm font-bold text-red-500">
              Há parceiro com restrição de tipos de brinde sem nenhum tipo escolhido. Escolha ao
              menos um tipo ou libere todos antes de salvar.
            </p>
          )}
          {issueKinds.has('giftTypesPartnerNotListed') && (
            <p className="text-sm font-bold text-red-500">
              Há restrição de tipos de brinde para parceiro fora da lista de Parceiros. Acrescente-o
              à lista ou libere todos os tipos dele antes de salvar.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs font-semibold text-text-muted">{processHint()}</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          {state === 'unsaved' && (
            <button
              type="button"
              onClick={() => setLocal(null)}
              disabled={isBusy}
              className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-border bg-card hover:bg-border text-text-base font-bold cursor-pointer disabled:opacity-50"
            >
              <RotateCcw size={16} />
              Descartar alterações
            </button>
          )}
          <button
            type="button"
            // No estado vazio, salvar grava explicitamente o filtro vazio ("tudo").
            onClick={() =>
              saveMutation.mutate(
                local
                  ? { edit: local, explicitEmpty: false }
                  : {
                      edit: { document: working, base: serverDraftDocument(view) },
                      explicitEmpty: true,
                    },
              )
            }
            disabled={(state !== 'unsaved' && state !== 'empty') || issues.length > 0 || isBusy}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-primary text-primary hover:bg-primary/10 font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save size={16} />
            {saveMutation.isPending ? 'Salvando...' : 'Salvar rascunho'}
          </button>
          <button
            type="button"
            onClick={() => void requestProcess()}
            disabled={!canProcess || isBusy}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-bold shadow-xl shadow-primary/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Play size={16} />
            Processar configuração
          </button>
        </div>
      </div>

      {confirmBaseline && (
        <ProcessConfirmModal
          // Os avisos são do rascunho CONFERIDO, não do que a tela mostra agora.
          narrowings={findNarrowing(published, confirmBaseline.draft)}
          widenings={findWidening(published, confirmBaseline.draft)}
          names={names}
          baselineNote={<UnappliedBaselineNote view={view} pushStatus={pushStatus} />}
          isProcessing={processMutation.isPending || isCheckingDraft}
          onCancel={() => setConfirmBaseline(null)}
          onConfirm={() => void confirmProcess()}
        />
      )}
    </div>
  )
}
