import { useQuery } from '@tanstack/react-query'
import { CircleDot } from 'lucide-react'
import { formatDateTime } from '../../lib/format'
import { queryKeys } from '../../lib/query/query-keys'
import { listAudit, type AuditEntry } from './api/audit-api'
import { describeAuditAction } from './audit-action-labels'
import { maskPayload } from './payload-mask'
import { useActorLabel } from './use-actor-label'

/** Teto alto de propósito (ver `VoucherTimeline`/`AuditPage`): a trilha de um
 * objeto costuma ter poucas linhas; isto só limita um caso patológico. */
const TIMELINE_LIMIT = 200

function AuditTimelineRow({ entry }: { entry: AuditEntry }) {
  const who = useActorLabel(entry.actorUserId)
  const maskedPayload = maskPayload(entry.payload)
  const hasPayload = Object.keys(maskedPayload).length > 0

  return (
    <li
      data-action={entry.action}
      className="flex gap-3 rounded-2xl border border-border/50 bg-page/50 p-3"
    >
      <div className="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center bg-primary/10 text-primary">
        <CircleDot size={16} aria-hidden="true" />
      </div>
      <div className="min-w-0 text-sm">
        <p className="font-bold text-text-base">{describeAuditAction(entry.action)}</p>
        <p className="text-xs text-text-muted font-medium">
          {formatDateTime(entry.occurredAt)} · <span>{who}</span>
        </p>
        {hasPayload && (
          <details className="mt-1 text-xs text-text-muted">
            <summary className="cursor-pointer">Detalhes</summary>
            <pre className="whitespace-pre-wrap break-all">
              {JSON.stringify(maskedPayload, null, 2)}
            </pre>
          </details>
        )}
      </div>
    </li>
  )
}

/**
 * Linha do tempo compacta de UM objeto (PP-108) — reutilizável nas páginas
 * de voucher, extrato e usuário. Sempre `GET /audit?entity=&entityId=`,
 * cronológica (mais antigo primeiro, como uma linha do tempo de verdade).
 * Só renderiza algo pra quem tem `canViewAudit` — a página que a embute é
 * quem decide isso (ver `StatementDetailPage.tsx`), não este componente.
 */
export function AuditTimeline({
  entity,
  entityId,
}: {
  /** Uma ou várias entidades com o mesmo `entityId` (ex.: o extrato grava
   * transições sob `Statement` e a aprovação com senha sob `MonthlyStatement`). */
  entity: string | readonly string[]
  entityId: string
}) {
  const entities = typeof entity === 'string' ? [entity] : entity
  const params = { entity, entityId, sort: 'occurredAt', limit: TIMELINE_LIMIT }
  const query = useQuery({
    queryKey: queryKeys.audit.forEntity(entities.join('+'), entityId),
    queryFn: () => listAudit(params),
  })

  if (query.isPending) {
    return (
      <div className="space-y-2" aria-busy="true">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-12 rounded-2xl bg-border/40 animate-pulse" />
        ))}
      </div>
    )
  }

  // Só sem dado: um refetch de fundo que falha mantém o histórico na tela.
  if (query.isError && query.data === undefined) {
    return (
      <p role="alert" className="text-sm font-bold text-red-500">
        Não foi possível carregar o histórico.
      </p>
    )
  }

  const items = query.data?.items ?? []
  if (items.length === 0) {
    return <p className="text-sm font-medium text-text-muted">Nenhum evento registrado.</p>
  }

  return (
    <ol className="space-y-3">
      {items.map((entry) => (
        <AuditTimelineRow key={entry.id} entry={entry} />
      ))}
    </ol>
  )
}
