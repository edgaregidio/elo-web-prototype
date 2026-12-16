import { useCachedQueryData } from '../../../hooks/use-cached-query-data'
import { useNow } from '../../../hooks/use-now'
import { queryKeys } from '../../../lib/query/query-keys'
import type {
  SyncConfigStatusResponse,
  SyncConfigView,
} from '../../sync-config/types/sync-config.types'
import { useEffect } from 'react'
import {
  policyPushSettled,
  usePolicyPushWatch,
  useSyncPolicyStatus,
} from '../hooks/use-sync-policy-status'
import { PolicyPushStatus } from './PolicyPushStatus'

const FILTER_PUSH_TEXT: Record<SyncConfigView['push']['status'], string> = {
  NEVER_PUBLISHED: 'nada publicado por esta tela',
  PENDING: 'enviando ao gav-tse',
  CONFIRMED: 'aceita pelo gav-tse',
  UNCONFIRMED: 'aceita, sem confirmação',
  REJECTED: 'recusada pelo gav-tse',
  STALE: 'recusada como obsoleta',
}

/** A linha do recorte global, a partir do que a seção dele já leu (sem consultar de novo). */
function GlobalFilterLine() {
  const view = useCachedQueryData<SyncConfigView>(queryKeys.syncConfig.detail())
  const status = useCachedQueryData<SyncConfigStatusResponse>(queryKeys.syncConfig.status())
  if (!view) return <p className="text-sm font-semibold text-text-muted">Lendo o recorte...</p>
  const remote = status?.remote
  const inForce = !remote
    ? 'em vigor: lendo'
    : remote.reachable === false
      ? 'gav-tse não respondeu à leitura'
      : remote.version !== null
        ? `em vigor v${remote.version}${remote.source === 'secret' ? ' (configuração de ambiente)' : ''}${
            remote.appliedAt ? ' (aplicada)' : ''
          }`
        : 'versão em vigor desconhecida'
  return (
    <p className="text-sm font-semibold text-text-base">
      {view.published ? `Publicada v${view.published.version}` : 'Nada publicado'} ·{' '}
      {FILTER_PUSH_TEXT[view.push.status]} · {inForce}
    </p>
  )
}

/**
 * A faixa do topo da página "Sincronização com o TSE" (PP-345, R3.8 e R3.9):
 * os DOIS pushes ao gav-tse — o do recorte global e o da política —,
 * publicado aqui × em vigor lá. Quem não pode ler uma das metades vê o porquê.
 */
export function SyncStatusStrip({
  canGlobal,
  canPolicy,
}: {
  canGlobal: boolean
  canPolicy: boolean
}) {
  // Só para o "ainda pendente" depois do teto de acompanhamento.
  const now = useNow(15_000)
  const policy = useSyncPolicyStatus({ enabled: canPolicy })
  const [watch, setWatch] = usePolicyPushWatch()
  // Desfecho visto: para de acompanhar — um PENDING futuro é de outra escrita.
  const settled = watch !== null && policyPushSettled(policy.data, watch)
  useEffect(() => {
    if (settled) setWatch(null)
  }, [settled, setWatch])
  return (
    <div
      role="region"
      aria-label="Status dos envios ao gav-tse"
      className="grid gap-3 rounded-2xl border border-border bg-card p-4 md:grid-cols-2"
    >
      <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          Recorte global
        </p>
        {canGlobal ? (
          <GlobalFilterLine />
        ) : (
          <p className="text-sm font-medium text-text-muted">
            Gerido pelo super-admin da Pagana.
          </p>
        )}
      </div>
      <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          Política por empresa e unidade
        </p>
        {canPolicy ? (
          <PolicyPushStatus status={policy.data} failed={policy.isError} watch={watch} now={now} />
        ) : (
          <p className="text-sm font-medium text-text-muted">
            O status do envio requer a permissão canConfigureCompanySync.
          </p>
        )}
      </div>
    </div>
  )
}
