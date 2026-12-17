import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { UseQueryResult } from '@tanstack/react-query'
import { ClockAlert, TicketCheck, Wallet } from 'lucide-react'
import { ApiError } from '../../../lib/api/api-error'
import { formatCentsBRL } from '../../../lib/format'
import { usePermission } from '../../auth/hooks/use-permission'
import { useWorkContext } from '../../context/use-work-context'
import { withCompany } from '../../context/with-company'
import { StatusBadge } from '../../../components/list/StatusBadge'
import { TruncatedText } from '../../../components/list/TruncatedText'
import { PENDENCY_DAYS_THRESHOLD, type Pendency } from '../partner-kpis'
import { partnerBasePath } from '../partner-paths'
import { usePartnerOverview } from './use-partner-overview'

function Block({
  title,
  icon,
  query,
  className = '',
  children,
}: {
  title: string
  icon?: ReactNode
  query: Pick<UseQueryResult, 'isPending' | 'isError' | 'error' | 'refetch' | 'fetchStatus'>
  className?: string
  children: ReactNode
}) {
  const forbidden = query.error instanceof ApiError && query.error.isForbidden
  let body: ReactNode
  if (query.isError && forbidden) {
    body = <p className="text-sm text-text-muted">Sem permissão para ver este bloco.</p>
  } else if (query.isError) {
    body = (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-red-500">
          Não foi possível carregar
        </p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="cursor-pointer text-xs font-semibold text-primary underline dark:text-purple-300"
        >
          Tentar novamente
        </button>
      </div>
    )
  } else {
    body = children
  }
  return (
    <section
      aria-label={title}
      className={`flex flex-col rounded-2xl border border-border bg-card p-5 text-left ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          {title}
        </h3>
        {icon && (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary dark:bg-primary/25 dark:text-purple-200">
            {icon}
          </span>
        )}
      </div>
      <div className="mt-4 flex flex-1 flex-col justify-end">{body}</div>
    </section>
  )
}

// `usageRate`/`exceptionRate` chegam como FRAÇÃO (consumedCount / issuedCount),
// não porcentagem — `GET /dashboard/summary` as devolve assim.
const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`

function pendencyText(p: Pendency): string {
  if (p.kind === 'PENDING_ATTACHMENT') return `NF pendente há ${p.days} dias`
  if (p.kind === 'REJECTED') return `Rejeitado: ${p.reason ?? 'sem motivo informado'}`
  return `Em análise há ${p.days} dias`
}

const PENDENCY_TONE = { PENDING_ATTACHMENT: 'amber', REJECTED: 'red', IN_REVIEW: 'slate' } as const
const PENDENCY_LABEL = {
  PENDING_ATTACHMENT: 'Pendente de anexo',
  REJECTED: 'Rejeitado',
  IN_REVIEW: 'Em análise',
} as const

export function PartnerOverviewTab({ partnerId, now }: { partnerId: string; now?: Date }) {
  const { canViewMonetaryTotals } = usePermission()
  const { companyId } = useWorkContext()
  // `new Date()` fixado uma vez por montagem — passado cru no corpo do
  // componente, um `Date` novo a cada render faria os `select` de
  // Aging/Pendências (que fecham sobre `now`) recalcular em todo re-render.
  const [defaultNow] = useState(() => new Date())
  const { periodStatements, consumed, aging, pendencies, summary } = usePartnerOverview(
    partnerId,
    now ?? defaultNow,
  )

  const money = (cents: number | undefined) =>
    canViewMonetaryTotals && cents !== undefined ? formatCentsBRL(cents) : '—'

  /**
   * Leva o filtro que a aba Financeiro de fato entende (`ano`/`status`), a
   * partir do próprio extrato da pendência — não `?periodo=`, que a aba
   * ignora (useListState({ filters: ['ano', 'status'] })), um "filtro
   * fantasma" que cairia na lista inteira sem destaque nenhum.
   */
  const pendencyHref = (p: Pendency) =>
    withCompany(
      `${partnerBasePath(partnerId)}/financeiro?ano=${p.period.slice(0, 4)}&status=${p.kind}`,
      companyId,
    )

  const totals = consumed.data?.totals
  const buckets = [
    { key: 'upTo30', label: '0–30 dias' },
    { key: 'from31to60', label: '31–60 dias' },
    { key: 'over60', label: 'Mais de 60 dias' },
  ] as const

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Block
          title="Repasse do período"
          icon={<Wallet size={15} />}
          query={periodStatements}
          className="min-h-[132px]"
        >
          <p className="text-2xl font-bold tabular-nums leading-tight text-text-base">
            {money(periodStatements.data?.repasseCents)}
          </p>
          <p className="mt-1.5 text-xs text-text-muted">Total apurado no período</p>
        </Block>

        <Block
          title="Consumidos"
          icon={<TicketCheck size={15} />}
          query={consumed}
          className="min-h-[132px]"
        >
          <p className="text-2xl font-bold tabular-nums leading-tight text-text-base">
            {consumed.data ? consumed.data.total.toLocaleString('pt-BR') : '—'}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-text-muted">
            {canViewMonetaryTotals && totals?.sumCents !== undefined && (
              <span className="font-medium tabular-nums text-text-base">
                {formatCentsBRL(totals.sumCents)}
              </span>
            )}
            {totals && (
              <span>
                {/* "Cortesia" em toda a web (decisão do dono, 31/10). */}
                Cortesias: {(totals.quantitativeCount ?? 0).toLocaleString('pt-BR')}
              </span>
            )}
          </div>
        </Block>

        <Block
          title="Pendentes de pagamento"
          icon={<ClockAlert size={15} />}
          query={periodStatements}
          className="min-h-[132px]"
        >
          <p className="text-2xl font-bold tabular-nums leading-tight text-text-base">
            {money(periodStatements.data?.pendingCents)}
          </p>
          <p className="mt-1.5 text-xs text-text-muted">Aguardando fechamento ou quitação</p>
        </Block>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Block title="Aging" query={aging}>
          <ul className="overflow-hidden rounded-xl border border-border bg-surface divide-y divide-border/60 text-sm">
            {buckets.map(({ key, label }) => (
              <li key={key} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <span className="text-xs font-medium text-text-muted">{label}</span>
                <span className="flex items-center gap-2.5 font-semibold tabular-nums text-text-base">
                  <span className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-semibold text-text-muted">
                    {aging.data ? aging.data.counts[key] : '—'}
                  </span>
                  {canViewMonetaryTotals && aging.data && (
                    <span className="text-xs font-semibold">
                      {formatCentsBRL(aging.data.cents[key])}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Block>

        <Block title="Uso / exceções" query={summary}>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-between rounded-xl border border-border bg-surface p-4 min-h-[104px]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Uso
              </p>
              <p className="mt-auto pt-3 text-2xl font-bold tabular-nums text-text-base">
                {pct(summary.data?.usageRate)}
              </p>
            </div>
            <div className="flex flex-col justify-between rounded-xl border border-border bg-surface p-4 min-h-[104px]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Exceções
              </p>
              <p className="mt-auto pt-3 text-2xl font-bold tabular-nums text-text-base">
                {pct(summary.data?.exceptionRate)}
              </p>
            </div>
          </div>
        </Block>
      </div>

      <Block title="Pendências" query={pendencies}>
        {pendencies.data && pendencies.data.length === 0 && (
          <p className="text-sm text-text-muted">
            Nenhuma pendência (limite de {PENDENCY_DAYS_THRESHOLD} dias).
          </p>
        )}
        {pendencies.data && pendencies.data.length > 0 && (
          <ul className="overflow-hidden rounded-xl border border-border bg-surface divide-y divide-border/60">
            {pendencies.data.map((p) => (
              <li key={p.statementId} className="min-w-0">
                {/* `pendencyText` embute o motivo de rejeição (texto livre digitado
                    por um revisor, sem tratamento nenhum) — mesmo risco do antigo
                    PartnerDetails.tsx, mesma regra de truncamento (PP-331). */}
                <Link
                  to={pendencyHref(p)}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-card/40 min-w-0"
                >
                  <span className="min-w-0">
                    <TruncatedText
                      value={`${p.period} · ${pendencyText(p)}`}
                      maxWidthClass="max-w-full"
                    />
                  </span>
                  <span className="shrink-0">
                    <StatusBadge tone={PENDENCY_TONE[p.kind]} label={PENDENCY_LABEL[p.kind]} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Block>
    </div>
  )
}
