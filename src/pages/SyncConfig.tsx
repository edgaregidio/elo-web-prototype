import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, RotateCcw, Save } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { queryKeys } from '../lib/query/query-keys'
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
import {
  addId,
  deriveDraftState,
  findNarrowing,
  removeId,
  serverDraftDocument,
  validateDocument,
  viewPushStatus,
  type ListDimension,
} from '../features/sync-config/sync-config-state'
import type { SyncFilterDocument } from '../features/sync-config/types/sync-config.types'

/** Enquanto o push está pendente, o painel de status se atualiza neste intervalo. */
const PENDING_PUSH_POLL_MS = 5_000

const SYNC_CONFIG_STATUS_MESSAGES = {
  403: 'Somente superadmin Pagana pode gerenciar a configuração global de sincronização.',
} as const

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
  // `null` = nenhuma edição local: a tela mostra o rascunho do servidor.
  const [localDocument, setLocalDocument] = useState<SyncFilterDocument | null>(null)
  const [showConfirm, setShowConfirm] = useState(false)

  const configQuery = useQuery({
    queryKey: queryKeys.syncConfig.detail(),
    queryFn: getSyncConfig,
    refetchInterval: (query) =>
      viewPushStatus(query.state.data) === 'pending' ? PENDING_PUSH_POLL_MS : false,
  })
  const view = configQuery.data

  const working = localDocument ?? serverDraftDocument(view)
  const state = deriveDraftState(view, working)
  const narrowings = useMemo(
    () => findNarrowing(view?.published?.document, working),
    [view?.published?.document, working],
  )
  const issues = validateDocument(working)
  const issueKinds = new Set(issues.map((issue) => issue.kind))
  const pushFailed = viewPushStatus(view) === 'error'
  // Reprocessar o mesmo rascunho só faz sentido para repetir um push que
  // falhou; e um rascunho que a própria tela aponta como inválido não vai.
  const canProcess =
    issues.length === 0 && (state === 'saved' || (state === 'processed' && pushFailed))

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

  const saveMutation = useMutation({
    mutationFn: (document: SyncFilterDocument) => saveSyncConfigDraft(document),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.syncConfig.detail(), updated)
      setLocalDocument(null)
      notify.success(
        'Rascunho salvo',
        'Nada foi aplicado em produção. Use "Processar configuração" para publicar.',
      )
    },
    onError: (err) => {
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
    mutationFn: () => processSyncConfig(),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.syncConfig.detail(), updated)
      setShowConfirm(false)
      notify.success(
        'Processamento iniciado',
        `Versão ${updated.published ? `v${updated.published.version} ` : ''}publicada. O envio ao gav-tse está em andamento: acompanhe no painel de status.`,
      )
    },
    onError: (err) => {
      setShowConfirm(false)
      notify.error(
        'Erro ao processar',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: {
            ...SYNC_CONFIG_STATUS_MESSAGES,
            422: 'O rascunho foi recusado pela validação do gav-tse e nada foi publicado. Revise, salve e processe de novo.',
            409: 'A configuração mudou desde que você abriu a tela. Atualize e confira antes de processar.',
          },
          fallback: 'Não foi possível processar a configuração. Nada foi publicado.',
        }),
      )
    },
  })

  const isBusy = saveMutation.isPending || processMutation.isPending

  function edit(next: SyncFilterDocument) {
    setLocalDocument(next)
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

      <DraftStateBanner state={state} view={view} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <SyncDimensionField
            dimension="tenants"
            title="Empresas"
            description="Empresas (tenants do TSE) cujos dados sincronizam."
            allLabel="Sem restrição: todas as empresas sincronizam."
            placeholder="Buscar empresa pelo nome..."
            ids={working.tenants}
            onAdd={(id) => editList('tenants', 'add', id)}
            onRemove={(id) => editList('tenants', 'remove', id)}
            disabled={isBusy}
          />
          <SyncDimensionField
            dimension="units"
            title="Unidades"
            description="Salas de vendas. Não alcança brindes PJ, que não têm unidade — para esses, restrinja por empresa."
            allLabel="Sem restrição: todas as unidades sincronizam."
            placeholder="Buscar unidade pelo nome..."
            ids={working.units}
            onAdd={(id) => editList('units', 'add', id)}
            onRemove={(id) => editList('units', 'remove', id)}
            disabled={isBusy}
          />
          <SyncDimensionField
            dimension="partners"
            title="Parceiros"
            description="Fornecedores cujos brindes sincronizam."
            allLabel="Sem restrição: todos os parceiros sincronizam."
            placeholder="Buscar parceiro pelo nome..."
            ids={working.partners}
            onAdd={(id) => editList('partners', 'add', id)}
            onRemove={(id) => editList('partners', 'remove', id)}
            disabled={isBusy}
          />
          <GiftTypesSection document={working} onChange={edit} disabled={isBusy} />
        </div>

        <div className="space-y-6">
          <SyncStatusPanel
            view={view}
            onRefresh={() => void configQuery.refetch()}
            isRefreshing={configQuery.isFetching}
          />
        </div>
      </div>

      <NarrowingWarning narrowings={narrowings} />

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
              : canProcess
                ? 'O rascunho salvo está pronto para ser processado.'
                : 'Nada a processar: a configuração salva já é a versão publicada.'}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          {state === 'unsaved' && (
            <button
              type="button"
              onClick={() => setLocalDocument(null)}
              disabled={isBusy}
              className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-border bg-card hover:bg-border text-text-base font-bold cursor-pointer disabled:opacity-50"
            >
              <RotateCcw size={16} />
              Descartar alterações
            </button>
          )}
          <button
            type="button"
            onClick={() => saveMutation.mutate(working)}
            disabled={state !== 'unsaved' || issues.length > 0 || isBusy}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-primary text-primary hover:bg-primary/10 font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save size={16} />
            {saveMutation.isPending ? 'Salvando...' : 'Salvar rascunho'}
          </button>
          <button
            type="button"
            onClick={() => setShowConfirm(true)}
            disabled={!canProcess || isBusy}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-bold shadow-xl shadow-primary/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Play size={16} />
            Processar configuração
          </button>
        </div>
      </div>

      {showConfirm && (
        <ProcessConfirmModal
          narrowings={narrowings}
          isProcessing={processMutation.isPending}
          onCancel={() => setShowConfirm(false)}
          onConfirm={() => processMutation.mutate()}
        />
      )}
    </div>
  )
}
