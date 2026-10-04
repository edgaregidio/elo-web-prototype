import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, RotateCcw, Save } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { queryKeys } from '../lib/query/query-keys'
import { usePermission } from '../features/auth/hooks/use-permission'
import {
  getSyncConfig,
  processSyncConfig,
  saveSyncConfigDraft,
} from '../features/sync-config/api/sync-config-api'
import { DraftStateBanner } from '../features/sync-config/components/DraftStateBanner'
import { GiftTypesSection } from '../features/sync-config/components/GiftTypesSection'
import { NarrowingWarning } from '../features/sync-config/components/NarrowingWarning'
import { ProcessConfirmModal } from '../features/sync-config/components/ProcessConfirmModal'
import { SyncDimensionField } from '../features/sync-config/components/SyncDimensionField'
import { SyncStatusPanel } from '../features/sync-config/components/SyncStatusPanel'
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
  derivePushStatus,
  deriveScreenStatus,
  documentsEqual,
  findNarrowing,
  findWidening,
  isPushStuck,
  pendingPushKey,
  removeId,
  serverDraftDocument,
  type ListDimension,
} from '../features/sync-config/sync-config-state'
import type {
  SyncConfigView,
  SyncFilterDocument,
} from '../features/sync-config/types/sync-config.types'

/** Enquanto o push está pendente, o painel de status se atualiza neste intervalo. */
const PENDING_PUSH_POLL_MS = 5_000

const SYNC_CONFIG_STATUS_MESSAGES = {
  403: 'Somente superadmin Pagana pode gerenciar a configuração global de sincronização.',
} as const

/** O rascunho do servidor já não é aquele sobre o qual a edição começou. */
class DraftChangedError extends Error {
  readonly view: SyncConfigView

  constructor(view: SyncConfigView) {
    super('O rascunho mudou no servidor')
    this.view = view
  }
}

const DRAFT_CHANGED_TITLE = 'O rascunho mudou'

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
  // O rascunho que o operador conferiu ao abrir a confirmação; `null` = fechada.
  const [confirmBaseline, setConfirmBaseline] = useState<SyncFilterDocument | null>(null)
  const [isCheckingDraft, setIsCheckingDraft] = useState(false)
  // Só o "Atualizar status" manual gira o botão; o polling não.
  const [isManualRefresh, setIsManualRefresh] = useState(false)
  // Desde quando ESTA tela vê o push atual pendente (relógio do navegador).
  const [pendingWatch, setPendingWatch] = useState<{ key: string; since: number } | null>(null)
  const watchingSince = (data: SyncConfigView | undefined) => {
    const key = pendingPushKey(data, derivePushStatus(data))
    return key !== null && pendingWatch?.key === key ? pendingWatch.since : null
  }

  const configQuery = useQuery({
    queryKey: queryKeys.syncConfig.detail(),
    queryFn: getSyncConfig,
    // Polling só enquanto o push está pendente e ainda não travou.
    // O instante de observação inclui as tentativas que FALHARAM: com a API
    // fora, o corte de travado continua correndo e o polling termina.
    refetchInterval: (query) => {
      const data = query.state.data
      const pushStatus = derivePushStatus(data)
      const observed = Math.max(query.state.dataUpdatedAt, query.state.errorUpdatedAt)
      return pushStatus === 'pending' &&
        !isPushStuck(data, pushStatus, observed, watchingSince(data))
        ? PENDING_PUSH_POLL_MS
        : false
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

  const working = local && !localMatchesServer ? local.document : serverDraftDocument(view)
  const status = deriveScreenStatus(view, working, observedAt, watchingSince(view))
  const { state, issues, pushStatus, canProcess, canRetryPush } = status

  // Ajuste de estado durante o render (padrão do React para estado derivado
  // de props): um push pendente novo reinicia a contagem; nenhum a zera.
  const currentPendingKey = pendingPushKey(view, pushStatus)
  if ((pendingWatch?.key ?? null) !== currentPendingKey) {
    setPendingWatch(
      currentPendingKey ? { key: currentPendingKey, since: configQuery.dataUpdatedAt } : null,
    )
  }
  const narrowings = findNarrowing(view?.published?.document, working)
  const widenings = findWidening(view?.published?.document, working)
  const issueKinds = new Set(issues.map((issue) => issue.kind))

  // Nomes resolvidos aqui, uma vez, e repassados a todas as seções e avisos.
  // Incluem os ids da versão PUBLICADA: os avisos de estreitamento nomeiam
  // justamente o que está saindo da tela.
  const published = view?.published?.document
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
  useEffect(() => storeLocalEdit(userId, local), [userId, local])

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
    // O PATCH não carrega pré-condição (o PP-234 não define uma), então a
    // conferência é aqui: se o rascunho do servidor já não é a base desta
    // edição, outro superadmin salvou no meio — não sobrescrever às cegas.
    mutationFn: async (edit: LocalEdit) => {
      const fresh = await getSyncConfig()
      if (!documentsEqual(serverDraftDocument(fresh), edit.base)) {
        throw new DraftChangedError(fresh)
      }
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
    onError: async (err) => {
      if (err instanceof DraftChangedError) {
        await storeView(err.view)
        // A nova base é o rascunho atual: salvar de novo é sobrescrevê-lo de
        // propósito. Se o outro salvou exatamente isto, não há o que salvar.
        const current = serverDraftDocument(err.view)
        setLocal((prev) =>
          prev && !documentsEqual(prev.document, current) ? { ...prev, base: current } : null,
        )
        notify.warning(
          DRAFT_CHANGED_TITLE,
          'Outro superadmin salvou um rascunho enquanto você editava. Suas alterações NÃO foram salvas: descarte-as para ver o rascunho atual, ou salve de novo para sobrescrevê-lo.',
        )
        return
      }
      notify.error(
        'Erro ao salvar',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: {
            ...SYNC_CONFIG_STATUS_MESSAGES,
            400: 'O servidor recusou o formato da configuração. Revise os itens escolhidos.',
            422: 'O servidor recusou o formato da configuração. Revise os itens escolhidos.',
          },
          fallback: 'Não foi possível salvar o rascunho.',
        }),
      )
    },
  })

  const processMutation = useMutation({
    /**
     * `retryDocument`: repetir o envio da versão publicada. O POST publica o
     * rascunho SALVO, então o publicado é gravado como rascunho e processado
     * — sempre o mesmo caminho, exista ou não um rascunho igual a ele.
     */
    mutationFn: async (retryDocument: SyncFilterDocument | null) => {
      if (retryDocument) {
        // A mesma conferência do salvar: um rascunho DIFERENTE salvo desde a
        // última leitura seria apagado por esta gravação.
        const fresh = await getSyncConfig()
        if (fresh.draft !== null && !documentsEqual(fresh.draft.document, retryDocument)) {
          throw new DraftChangedError(fresh)
        }
        await saveSyncConfigDraft(retryDocument)
      }
      return processSyncConfig()
    },
    onSuccess: async (updated) => {
      await storeView(updated)
      setConfirmBaseline(null)
      notify.success(
        'Processamento iniciado',
        `Versão ${updated.published ? `v${updated.published.version} ` : ''}publicada. O envio ao gav-tse está em andamento: acompanhe no painel de status.`,
      )
    },
    onError: async (err) => {
      setConfirmBaseline(null)
      if (err instanceof DraftChangedError) {
        await storeView(err.view)
        notify.warning(
          DRAFT_CHANGED_TITLE,
          'Outro superadmin salvou um rascunho e nada foi processado. Confira o rascunho atual na tela.',
        )
        return
      }
      // O que quer que tenha dado errado, a tela volta a mostrar o estado real.
      void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.detail() })
      notify.error(
        'Erro ao processar',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: {
            ...SYNC_CONFIG_STATUS_MESSAGES,
            422: 'O rascunho foi recusado pela validação do gav-tse e nada foi publicado. Revise, salve e processe de novo.',
            // Para quando o backend recusar um rascunho trocado (pré-condição):
            // o contrato do PP-234 ainda não a define.
            409: 'A configuração mudou enquanto você processava e nada foi publicado. A tela foi atualizada: confira e processe de novo.',
          },
          fallback: 'Não foi possível processar a configuração. Nada foi publicado.',
        }),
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

  /**
   * O POST processa o rascunho que o SERVIDOR tem, e não manda nada que
   * permita a ele recusar um rascunho trocado (o PP-234 não define uma
   * pré-condição; é o conserto de verdade, no backend). Até lá, a tela relê
   * antes de abrir a confirmação E antes de disparar: se outro superadmin
   * salvou ou já processou no meio, nada é enviado e a tela mostra o atual.
   */
  async function confirmStillProcessable(
    shown: SyncFilterDocument,
  ): Promise<{ fresh: SyncConfigView; retry: boolean } | null> {
    setIsCheckingDraft(true)
    const result = await configQuery.refetch()
    setIsCheckingDraft(false)
    if (result.isError) {
      notify.error(
        'Erro ao processar',
        describeApiError(result.error, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: SYNC_CONFIG_STATUS_MESSAGES,
          fallback: 'Não foi possível conferir o rascunho atual. Nada foi publicado.',
        }),
      )
      return null
    }
    const fresh = result.data
    if (!fresh) return null
    const freshDraft = serverDraftDocument(fresh)
    if (!documentsEqual(freshDraft, shown)) {
      notify.warning(
        DRAFT_CHANGED_TITLE,
        'Outro superadmin alterou o rascunho. Confira a versão atualizada na tela antes de processar.',
      )
      return null
    }
    const freshStatus = deriveScreenStatus(
      fresh,
      freshDraft,
      Math.max(result.dataUpdatedAt, result.errorUpdatedAt),
      watchingSince(fresh),
    )
    if (!freshStatus.canProcess) {
      notify.warning(
        'Nada a processar',
        freshStatus.issues.length > 0
          ? 'O rascunho salvo tem problemas apontados na tela. Corrija, salve e processe de novo.'
          : freshStatus.state === 'processed'
            ? 'Esta configuração já foi processada, talvez por outro superadmin. Confira o painel de status.'
            : 'Não há o que processar agora. Confira o rascunho e o painel de status.',
      )
      return null
    }
    return { fresh, retry: freshStatus.canRetryPush }
  }

  async function refreshManually() {
    setIsManualRefresh(true)
    const result = await configQuery.refetch()
    setIsManualRefresh(false)
    if (result.isError) {
      notify.error(
        'Não foi possível atualizar',
        describeApiError(result.error, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: SYNC_CONFIG_STATUS_MESSAGES,
          fallback: 'O status mostrado pode estar desatualizado. Tente de novo em instantes.',
        }),
      )
    }
  }

  async function requestProcess() {
    const shown = serverDraftDocument(view)
    if (await confirmStillProcessable(shown)) setConfirmBaseline(shown)
  }

  function editList(dimension: ListDimension, action: 'add' | 'remove', id: string) {
    edit(action === 'add' ? addId(working, dimension, id) : removeId(working, dimension, id))
  }

  /** Confere contra o que o operador VIU ao abrir a confirmação, não contra o render atual. */
  async function confirmProcess() {
    if (!confirmBaseline) return
    const checked = await confirmStillProcessable(confirmBaseline)
    if (!checked) {
      setConfirmBaseline(null)
      return
    }
    processMutation.mutate(checked.retry ? (checked.fresh.published?.document ?? null) : null)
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
          {describeApiError(configQuery.error, {
            byCode: COMMON_API_ERROR_MESSAGES,
            byStatus: SYNC_CONFIG_STATUS_MESSAGES,
            fallback: 'Não foi possível carregar a configuração de sincronização.',
          })}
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

      <DraftStateBanner
        state={state}
        view={view}
        pushStatus={pushStatus}
        pushStuck={status.stuck}
        pushRejected={status.pushRejected}
      />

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
            pushStatus={pushStatus}
            stuck={status.stuck}
            appliedBehind={status.appliedBehind}
            staleSince={
              configQuery.isError && configQuery.dataUpdatedAt > 0
                ? new Date(configQuery.dataUpdatedAt).toISOString()
                : null
            }
            onRefresh={() => void refreshManually()}
            isRefreshing={isManualRefresh}
          />
        </div>
      </div>

      <NarrowingWarning narrowings={narrowings} names={names} />
      <WideningWarning widenings={widenings} partnerNames={names.partners} />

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
        <p className="text-xs font-semibold text-text-muted">
          {state === 'unsaved'
            ? 'Salve o rascunho antes de processar.'
            : issues.length > 0
              ? 'Corrija os problemas apontados antes de processar.'
              : state === 'processed' && status.pushRejected
                ? 'O gav-tse recusou esta versão: corrija o rascunho, salve e processe uma versão nova.'
                : canRetryPush
                  ? 'O envio da versão publicada não foi aplicado: processe novamente para repetir.'
                  : canProcess
                    ? 'O rascunho salvo está pronto para ser processado.'
                    : 'Nada a processar: a configuração salva já é a versão publicada.'}
        </p>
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
            onClick={() => local && saveMutation.mutate(local)}
            disabled={state !== 'unsaved' || issues.length > 0 || isBusy}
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
          narrowings={narrowings}
          widenings={widenings}
          names={names}
          isProcessing={processMutation.isPending || isCheckingDraft}
          onCancel={() => setConfirmBaseline(null)}
          onConfirm={() => void confirmProcess()}
        />
      )}
    </div>
  )
}
