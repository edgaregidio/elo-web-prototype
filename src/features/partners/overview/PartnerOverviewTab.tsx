import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { UseQueryResult } from '@tanstack/react-query'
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
  query,
  children,
}: {
  title: string
  query: Pick<UseQueryResult, 'isPending' | 'isError' | 'error' | 'refetch' | 'fetchStatus'>
  children: ReactNode
}) {
  const forbidden = query.error instanceof ApiError && query.error.isForbidden
  let body: ReactNode
  if (query.isError && forbidden) {
    body = <p className="text-sm text-muted-foreground">Sem permissão para ver este bloco.</p>
  } else if (query.isError) {
    body = (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-red-500">
          Não foi possível carregar
        </p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="text-xs font-bold underline"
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
      className="bg-card p-6 rounded-3xl border border-border shadow-sm text-left flex flex-col gap-3"
    >
      <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">
        {title}
      </h3>
      {body}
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
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
        <Block title="Repasse do período" query={periodStatements}>
          <p className="text-2xl font-black">{money(periodStatements.data?.repasseCents)}</p>
        </Block>

        <Block title="Consumidos" query={consumed}>
          <p className="text-2xl font-black">
            {consumed.data ? consumed.data.total.toLocaleString('pt-BR') : '—'}
          </p>
          {canViewMonetaryTotals && totals?.sumCents !== undefined && (
            <p className="text-sm">{formatCentsBRL(totals.sumCents)}</p>
          )}
          {totals && (
            <p className="text-xs text-muted-foreground">
              {/* "Cortesia" em toda a web (decisão do dono, 31/10). */}
              Cortesias: {(totals.quantitativeCount ?? 0).toLocaleString('pt-BR')}
            </p>
          )}
        </Block>

        <Block title="Pendentes de pagamento" query={periodStatements}>
          <p className="text-2xl font-black">{money(periodStatements.data?.pendingCents)}</p>
        </Block>

        <Block title="Aging" query={aging}>
          <ul className="flex flex-col gap-1 text-sm">
            {buckets.map(({ key, label }) => (
              <li key={key} className="flex items-center justify-between gap-3">
                <span>{label}</span>
                <span className="font-bold">
                  <span>{aging.data ? aging.data.counts[key] : '—'}</span>
                  {canViewMonetaryTotals && aging.data && (
                    <span className="ml-2">{formatCentsBRL(aging.data.cents[key])}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Block>

        <Block title="Uso / exceções" query={summary}>
          <div className="flex gap-6">
            <div>
              <p className="text-xs text-muted-foreground">Uso</p>
              <p className="text-2xl font-black">{pct(summary.data?.usageRate)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Exceções</p>
              <p className="text-2xl font-black">{pct(summary.data?.exceptionRate)}</p>
            </div>
          </div>
        </Block>
      </div>

      <Block title="Pendências" query={pendencies}>
        {pendencies.data && pendencies.data.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhuma pendência (limite de {PENDENCY_DAYS_THRESHOLD} dias).
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {pendencies.data?.map((p) => (
            <li key={p.statementId} className="min-w-0">
              {/* `pendencyText` embute o motivo de rejeição (texto livre digitado
                  por um revisor, sem tratamento nenhum) — mesmo risco do antigo
                  PartnerDetails.tsx, mesma regra de truncamento (PP-331). */}
              <Link
                to={pendencyHref(p)}
                className="flex items-center justify-between gap-3 text-sm hover:underline min-w-0"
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
      </Block>
    </div>
  )
}
