import { useEffect, useRef, useState } from 'react'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, RotateCcw, Save } from 'lucide-react'
import { queryKeys } from '../../../lib/query/query-keys'
import { usePermission } from '../../auth/hooks/use-permission'
import { getSyncConfig, getSyncConfigStatus } from '../api/sync-config-api'
import { DraftStateBanner } from './DraftStateBanner'
import { GiftTypesSection } from './GiftTypesSection'
import { NarrowingWarning } from './NarrowingWarning'
import { ProcessConfirmModal } from './ProcessConfirmModal'
import { SyncDimensionField } from './SyncDimensionField'
import { SyncStatusPanel } from './SyncStatusPanel'
import { UnappliedBaselineNote } from './UnappliedBaselineNote'
import { WideningWarning } from './WideningWarning'
import { describeSyncConfigError } from '../sync-config-errors'
import { useOptionNames } from '../hooks/use-option-names'
import { useSyncConfigActions } from '../hooks/use-sync-config-actions'
import { loadPendingWatch, storePendingWatch } from '../pending-watch-storage'
import { loadLocalEdit, storeLocalEdit, type LocalEdit } from '../local-edit-storage'
import { DIMENSION_LABELS, type DimensionNames } from '../sync-config-labels'
import {
  addId,
  deriveScreenStatus,
  documentsEqual,
  findNarrowing,
  findWidening,
  liveReadFor,
  processHint,
  pushInFlightOf,
  removeId,
  baselineDocument,
  serverDraftDocument,
  type ListDimension,
  type PendingWatch,
} from '../sync-config-state'
import type { SyncConfigStatusResponse, SyncFilterDocument } from '../types/sync-config.types'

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

/** Começa a acompanhar um pendente agora (chamada só de dentro de efeito). */
function startWatch(key: string): PendingWatch {
  return { key, since: Date.now() }
}

/** A resposta do `/status` com o instante em que foi PEDIDA (relógio do navegador). */
interface TimedStatus extends SyncConfigStatusResponse {
  requestedAt: number
}

async function fetchTimedStatus(): Promise<TimedStatus> {
  // Antes de pedir: uma resposta pedida antes de a tela ler `/sync-config`
  // pode ser de uma publicação anterior à que a tela mostra.
  const requestedAt = Date.now()
  return { ...(await getSyncConfigStatus()), requestedAt }
}

/**
 * O que dizer de uma lista vazia. No presente ("sincronizam") só quando a
 * versão PUBLICADA também está vazia nesta dimensão. Uma lista esvaziada só
 * na tela ou no rascunho ainda não vale em produção; e sem versão publicada
 * por esta tela o gav-tse usa o filtro de ambiente, que ela não conhece —
 * nos dois casos é o que ACONTECERIA se publicada assim.
 */
function emptyListLabel(publishedEmpty: boolean, all: string): string {
  return publishedEmpty
    ? `Sem restrição: ${all} sincronizam.`
    : `Lista vazia: publicada assim, ${all} sincronizariam.`
}

/**
 * O RECORTE GLOBAL de sincronização (PP-235; seção da página "Sincronização
 * com o TSE" desde o PP-345): quais empresas, unidades, parceiros e tipos de
 * brinde do TSE entram no Elo. Só superadmin Pagana com
 * `canManageGlobalSyncConfig` (a API exige as duas) — a página só monta esta
 * seção para quem pode (ver `pages/SyncConfig.tsx`).
 *
 * Fluxo rascunho → processar: editar só muda a tela; "Salvar rascunho"
 * grava sem aplicar nada; "Processar configuração" (com confirmação)
 * publica e empurra ao gav-tse.
 *
 * O código é o da tela do PP-235, movido sem mudar o comportamento — com uma
 * exceção (PP-345, R3.11): sem histórico no Elo, abre no filtro EM VIGOR no
 * gav-tse (`baselineDocument`), e não no vazio (= todos).
 */
export function GlobalFilterSection() {
  const { user } = usePermission()
  const userId = user?.id ?? 'anonymous'
  // Uma montagem POR usuário: se a sessão trocar de usuário com a tela
  // aberta, nada do anterior — a edição local, a confirmação aberta e o que
  // ela conferiu — passa para o novo (nem é gravado como dele).
  return <SyncConfigScreen key={userId} userId={userId} />
}

function SyncConfigScreen({ userId }: { userId: string }) {
  const queryClient = useQueryClient()
  // `null` = nenhuma edição local: a tela mostra o rascunho do servidor.
  const [local, setLocal] = useState<LocalEdit | null>(() => loadLocalEdit(userId))
  // Desde quando esta aba vê o push atual pendente (relógio do navegador).
  // No cache da consulta (sem expirar) e semeado/gravado em sessionStorage
  // por usuário (ver `pending-watch-storage`): sair, voltar ou recarregar
  // não recomeça a contagem de travado.
  const { data: pendingWatch = null } = useQuery<PendingWatch | null>({
    queryKey: queryKeys.syncConfig.pendingWatch(userId),
    queryFn: skipToken,
    initialData: () => loadPendingWatch(userId),
    gcTime: Infinity,
  })

  const configQuery = useQuery({
    queryKey: queryKeys.syncConfig.detail(),
    queryFn: getSyncConfig,
    // Sempre relê ao montar, mesmo com cache "fresco": o "travado" só é
    // afirmado com dados desta montagem (abaixo), e sem esta leitura a tela
    // ficaria presa num "Pendente" sem polling ao voltar dentro do staleTime.
    refetchOnMount: 'always',
    // Polling só enquanto o push está pendente e ainda não travou.
    // O instante de observação inclui as tentativas que FALHARAM: com a API
    // fora, o corte de travado continua correndo e o polling termina.
    refetchInterval: (query) => {
      const data = query.state.data
      const observed = Math.max(query.state.dataUpdatedAt, query.state.errorUpdatedAt)
      const { inFlight, key } = pushInFlightOf(data, observed, pendingWatch)
      if (!inFlight) return false
      // O recuo conta só o acompanhamento DESTE pendente (outra versão
      // recomeça rápido). Callback do TanStack, fora do render: ler o
      // relógio aqui é seguro.
      const since = pendingWatch && pendingWatch.key === key ? pendingWatch.since : null
      return pendingPollInterval(since === null ? 0 : Date.now() - since)
    },
  })
  const view = configQuery.data
  const observedAt = Math.max(configQuery.dataUpdatedAt, configQuery.errorUpdatedAt)

  // A leitura AO VIVO do gav-tse (`GET /sync-config/status`): o único lugar
  // com a versão em vigor lá. O push em si é acompanhado pelo `GET
  // /sync-config` (só o banco, como o backend recomenda); esta consulta vai
  // ao gav-tse, que o backend protege com uma leitura por 30 s.
  const statusQuery = useQuery({
    queryKey: queryKeys.syncConfig.status(),
    queryFn: fetchTimedStatus,
    refetchOnMount: 'always',
    // Uma falha aqui é só a versão em vigor desconhecida: a tela segue.
    retry: false,
    refetchInterval: (query) => {
      // Outra consulta está lendo o gav-tse agora: o backend pede para voltar em segundos.
      if (query.state.data?.remote.refreshing) return 5_000
      // Push a caminho: acompanhar também o lado de lá, devagar.
      return pushInFlightOf(view, observedAt, pendingWatch).inFlight ? 30_000 : false
    },
  })
  const liveStatus = statusQuery.data
  // A leitura ao vivo só vale contra a MESMA publicação que a tela mostra
  // (`liveReadFor`): com versões diferentes, as duas consultas falam de
  // publicações diferentes, e a tela relê a que estiver atrás (abaixo).
  const remote = liveReadFor(view, liveStatus)
  const remoteOutOfStep = view !== undefined && liveStatus !== undefined && remote === null

  // Onde a tela abre e o que conta como "não salvo" (PP-345): o rascunho, a
  // publicada, ou — sem histórico no Elo — o filtro EM VIGOR no gav-tse. A
  // base de concorrência das escritas continua `serverDraftDocument`.
  const baseline = baselineDocument(view, remote)

  // Uma edição guardada (ou deixada para trás) que é igual à base da tela
  // não tem o que salvar: volta a acompanhá-la. Só com os dados carregados —
  // antes disso a base é o vazio.
  const localMatchesServer =
    local !== null && view !== undefined && documentsEqual(local.document, baseline)
  if (localMatchesServer) setLocal(null)

  // Quando `local` casa com a base os dois documentos são iguais: tanto faz qual.
  const working = local?.document ?? baseline
  // "Travado" só com dados lidos NESTA montagem: o cache de uma visita
  // anterior pode trazer um pendente que já se resolveu.
  const status = deriveScreenStatus(
    view,
    remote,
    working,
    observedAt,
    pendingWatch,
    configQuery.isFetchedAfterMount,
  )
  const { state, issues, pushStatus, canProcess } = status

  // O push mudou de desfecho (ou de versão): a leitura ao vivo do gav-tse
  // também mudou — pedi-la de novo em vez de esperar o próximo intervalo.
  const pushKey = view ? `${view.push.status}@${view.push.version ?? ''}` : null
  const lastPushKey = useRef(pushKey)
  useEffect(() => {
    if (pushKey === null || pushKey === lastPushKey.current) return
    const first = lastPushKey.current === null
    lastPushKey.current = pushKey
    // A primeira carga já pediu o status junto (`refetchOnMount`).
    if (!first) void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.status() })
  }, [pushKey, queryClient])

  // O status foi calculado contra uma versão publicada MAIS NOVA que a desta
  // tela (outra aba ou outro superadmin processou, e só o status foi relido —
  // o polling dele, o "consultando"). A tela está atrás: reler. Até lá a
  // leitura ao vivo não é usada (`liveReadFor`).
  const statusLatest = liveStatus?.push.version ?? null
  const viewLatest = view?.published?.version ?? null
  const viewBehindStatus =
    view !== undefined &&
    statusLatest !== null &&
    (viewLatest === null || statusLatest > viewLatest)
  useEffect(() => {
    if (viewBehindStatus) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.detail() })
    }
  }, [viewBehindStatus, statusLatest, queryClient])

  // Quando a tela passou a mostrar a versão publicada ATUAL (a primeira
  // leitura que a trouxe). Um status pedido depois disso foi calculado depois
  // de uma leitura que já a tinha — não pode estar atrás dela. NÃO o
  // `dataUpdatedAt` corrente: ele anda a cada polling e a cada escrita com a
  // mesma versão, e um status já relido voltaria a parecer "pedido antes".
  const [viewVersionSince, setViewVersionSince] = useState<{
    version: number | null
    at: number
  } | null>(null)
  if (
    view !== undefined &&
    (viewVersionSince === null || viewVersionSince.version !== viewLatest)
  ) {
    setViewVersionSince({ version: viewLatest, at: configQuery.dataUpdatedAt })
  }

  // O inverso: o status é de ANTES da publicação que a tela mostra — pedido
  // antes de a tela ler `/sync-config` (as duas cargas da montagem correm
  // juntas). Depois da primeira carga, uma versão nova já pede o status (o
  // efeito do `pushKey`); este cobre o resto. Só um status pedido ANTES de a
  // tela mostrar esta versão é relido: um pedido depois já a reflete, e um
  // backend que ainda assim respondesse atrás não vira laço — nem com o
  // polling da tela. Sem cancelar a leitura em voo (a do `pushKey`, ou a da
  // montagem): repetir a pergunta cairia no "outra consulta está lendo"
  // (`refreshing`).
  const statusRequestedAt = liveStatus?.requestedAt ?? null
  const statusBehindView =
    liveStatus !== undefined &&
    viewLatest !== null &&
    viewVersionSince?.version === viewLatest &&
    (statusLatest === null || statusLatest < viewLatest) &&
    liveStatus.requestedAt < viewVersionSince.at
  useEffect(() => {
    if (statusBehindView) {
      void queryClient.invalidateQueries(
        { queryKey: queryKeys.syncConfig.status() },
        { cancelRefetch: false },
      )
    }
  }, [statusBehindView, statusRequestedAt, viewLatest, queryClient])

  // Um push pendente novo (outra versão) reinicia a contagem; nenhum a zera.
  const currentPendingKey = status.pendingKey
  const hasView = view !== undefined
  useEffect(() => {
    // Sem dados (carregando depois de o cache expirar), "nada pendente" é só
    // ausência de informação: apagar o acompanhamento recomeçaria a contagem.
    if (!hasView) return
    if ((pendingWatch?.key ?? null) === currentPendingKey) return
    // Agora (no efeito, fora do render): é quando ESTA tela viu o pendente —
    // não o instante de um cache de visita anterior.
    const next: PendingWatch | null = currentPendingKey ? startWatch(currentPendingKey) : null
    queryClient.setQueryData(queryKeys.syncConfig.pendingWatch(userId), next)
    storePendingWatch(userId, next)
  }, [hasView, currentPendingKey, pendingWatch?.key, queryClient, userId])
  const actions = useSyncConfigActions({
    view,
    liveStatus,
    refetch: () => configQuery.refetch(),
    pendingWatch,
    setLocal,
  })
  const { confirmBaseline, isBusy } = actions

  const published = view?.published?.filter
  const narrowings = findNarrowing(published, working)
  const widenings = findWidening(published, working)
  const issueKinds = new Set(issues.map((issue) => issue.kind))

  // Nomes resolvidos aqui, uma vez, e repassados a todas as seções e avisos.
  // Incluem os ids da versão PUBLICADA (os avisos de estreitamento nomeiam
  // justamente o que está saindo da tela) e, com a confirmação aberta, os dos
  // documentos que ela conferiu — o polling pode trazer outra versão
  // publicada enquanto o modal está aberto, e os avisos dele falam daqueles.
  const named = [
    working,
    published,
    confirmBaseline?.draft,
    confirmBaseline?.publishedDocument ?? undefined,
  ].filter((document): document is SyncFilterDocument => document != null)
  const names: DimensionNames = {
    tenants: useOptionNames(
      'tenants',
      named.flatMap((document) => document.tenants),
    ),
    units: useOptionNames(
      'units',
      named.flatMap((document) => document.units),
    ),
    partners: useOptionNames(
      'partners',
      named.flatMap((document) => [...document.partners, ...Object.keys(document.giftTypes)]),
    ),
  }

  // A edição pendente acompanha o armazenamento da aba (ver `local-edit-storage`).
  useEffect(() => {
    storeLocalEdit(userId, local)
  }, [userId, local])

  // Fechar a aba com alterações não salvas, ou com uma escrita em voo (cujo
  // desfecho ninguém veria), pede confirmação. Recarregar também pergunta:
  // o navegador não distingue recarregar de fechar, e fechar perde a edição.
  const guardUnload = state === 'unsaved' || actions.isWriting
  useEffect(() => {
    if (!guardUnload) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Navegadores mais antigos (Safari, Chrome < 119) só perguntam com isto.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [guardUnload])

  // PP-345: sem histórico no Elo, a base da tela é o filtro EM VIGOR lá, que
  // chega com o `/status`. Até ele chegar (ou enquanto outra consulta o lê), a
  // tela mostraria o vazio (= TODOS): editar ou salvar em cima disso gravaria
  // "tudo", ou uma edição que perde o resto do filtro de lá. Trava até saber —
  // uma falha da leitura destrava (a nota diz que o filtro não pôde ser lido).
  const awaitingBaseline =
    view !== undefined &&
    !view.draft &&
    !view.published &&
    local === null &&
    !statusQuery.isError &&
    (liveStatus === undefined || liveStatus.remote.refreshing)
  const editLocked = isBusy || awaitingBaseline
  const canSave =
    !awaitingBaseline && (state === 'unsaved' || (view !== undefined && view.draft === null))

  function edit(next: SyncFilterDocument) {
    const server = serverDraftDocument(view)
    // Edições que se anulam voltam a acompanhar a base: um `local` igual a
    // ela ficaria preso a ele mesmo depois de o servidor mudar.
    if (documentsEqual(next, baseline)) {
      setLocal(null)
      return
    }
    setLocal((prev) => ({ document: next, base: prev?.base ?? server }))
  }

  function editList(dimension: ListDimension, action: 'add' | 'remove', id: string) {
    edit(action === 'add' ? addId(working, dimension, id) : removeId(working, dimension, id))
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
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black tracking-tighter text-text-base">Recorte global</h2>
        <p className="mt-1 text-sm md:text-base font-medium text-text-muted">
          Quais empresas, unidades, parceiros e tipos de brinde do TSE entram no Elo. Lista vazia
          significa “todos”.
        </p>
      </div>

      <DraftStateBanner view={view} remote={remote} status={status} />
      {awaitingBaseline && (
        <p role="status" className="text-sm font-bold text-text-muted">
          Lendo o filtro em vigor no gav-tse antes de liberar a edição...
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <SyncDimensionField
            dimension="tenants"
            title={DIMENSION_LABELS.tenants}
            description="Empresas (tenants do TSE) cujos dados sincronizam."
            allLabel={emptyListLabel(published?.tenants.length === 0, 'todas as empresas')}
            placeholder="Buscar empresa pelo nome..."
            ids={working.tenants}
            names={names.tenants}
            onAdd={(id) => editList('tenants', 'add', id)}
            onRemove={(id) => editList('tenants', 'remove', id)}
            disabled={editLocked}
          />
          <SyncDimensionField
            dimension="units"
            title={DIMENSION_LABELS.units}
            description="Salas de vendas. Não alcança brindes PJ, que não têm unidade — para esses, restrinja por empresa."
            allLabel={emptyListLabel(published?.units.length === 0, 'todas as unidades')}
            placeholder="Buscar unidade pelo nome..."
            ids={working.units}
            names={names.units}
            onAdd={(id) => editList('units', 'add', id)}
            onRemove={(id) => editList('units', 'remove', id)}
            disabled={editLocked}
          />
          <SyncDimensionField
            dimension="partners"
            title={DIMENSION_LABELS.partners}
            description="Fornecedores cujos brindes sincronizam."
            allLabel={emptyListLabel(published?.partners.length === 0, 'todos os parceiros')}
            placeholder="Buscar parceiro pelo nome..."
            ids={working.partners}
            names={names.partners}
            onAdd={(id) => editList('partners', 'add', id)}
            onRemove={(id) => editList('partners', 'remove', id)}
            disabled={editLocked}
          />
          <GiftTypesSection
            document={working}
            publishedUnrestricted={
              published !== undefined && Object.keys(published.giftTypes).length === 0
            }
            partnerNames={names.partners}
            onChange={edit}
            disabled={editLocked}
          />
        </div>

        <div className="space-y-6">
          <SyncStatusPanel
            view={view}
            remote={remote}
            remoteFailed={statusQuery.isError}
            remoteOutOfStep={remoteOutOfStep}
            status={status}
            staleSince={
              configQuery.isError && configQuery.dataUpdatedAt > 0
                ? new Date(configQuery.dataUpdatedAt).toISOString()
                : null
            }
            onRefresh={() => void actions.refreshManually()}
            isRefreshing={actions.isRefreshing}
          />
        </div>
      </div>

      <NarrowingWarning narrowings={narrowings} names={names} />
      <WideningWarning widenings={widenings} partnerNames={names.partners} />
      {state !== 'processed' && (
        <UnappliedBaselineNote view={view} remote={remote} pushStatus={pushStatus} />
      )}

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
        <p className="text-xs font-semibold text-text-muted">{processHint(status)}</p>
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
            // Sem rascunho no servidor (estado vazio, ou só a versão publicada),
            // salvar grava explicitamente o que a tela mostra — no vazio, o
            // filtro vazio ("tudo"). Sem rascunho nada se processa nem se reenvia.
            onClick={() =>
              actions.save(
                local
                  ? { edit: local, explicitEmpty: false }
                  : {
                      edit: { document: working, base: serverDraftDocument(view) },
                      explicitEmpty: true,
                    },
              )
            }
            disabled={!canSave || issues.length > 0 || isBusy}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-primary text-primary hover:bg-primary/10 font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save size={16} />
            {actions.isSaving ? 'Salvando...' : 'Salvar rascunho'}
          </button>
          <button
            type="button"
            onClick={() => void actions.requestProcess()}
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
          // ...contra o publicado visto ao abrir, não o que o polling trouxe depois.
          narrowings={findNarrowing(confirmBaseline.publishedDocument, confirmBaseline.draft)}
          widenings={findWidening(confirmBaseline.publishedDocument, confirmBaseline.draft)}
          names={names}
          isRetry={confirmBaseline.retry}
          retryRejected={confirmBaseline.recovery === 'fixOrResend'}
          counterBehind={confirmBaseline.counterBehind}
          counterBehindUnreadable={confirmBaseline.counterBehindUnreadable}
          unfiltered={confirmBaseline.unfiltered}
          // Reenvio não muda conteúdo: não há aviso de estreitar/alargar a ressalvar.
          baselineNote={
            confirmBaseline.retry ? null : (
              // A versão publicada e o status do push são os da resposta lida ao
              // abrir, como os avisos ao lado (a confirmação recusa se a versão
              // mudar); se ela vigora lá é a leitura ao vivo mais recente.
              <UnappliedBaselineNote
                view={confirmBaseline.viewAtOpen}
                remote={liveReadFor(confirmBaseline.viewAtOpen, liveStatus)}
                pushStatus={confirmBaseline.viewAtOpen?.push.status ?? null}
              />
            )
          }
          isProcessing={actions.isConfirming}
          onCancel={actions.closeConfirm}
          onConfirm={() => void actions.confirmProcess()}
        />
      )}
    </div>
  )
}
