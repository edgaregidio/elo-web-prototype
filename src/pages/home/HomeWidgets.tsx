import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { LineSeries } from '../../components/charts/LineSeries'
import { ChartError, ChartLoading } from '../../components/charts/ChartStates'
import { StatusBadge } from '../../components/list/StatusBadge'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { hasDashboardValueAccess } from '../../features/dashboard/dashboard-value-access'
import { inactiveNote } from '../../features/dashboard/establishment-count'
import { recentBillings } from '../../features/dashboard/recent-billings'
import { AGING_LABELS } from '../../features/reports/aging-labels'
import { formatCell } from '../../features/reports/report-columns'
import { FINANCE_QUEUE_TABS, financeQueueHref } from '../../features/statements/finance-queue-tabs'
import { STATEMENT_STATUS_LABELS } from '../../features/statements/types/statement.types'
import type { Voucher } from '../../features/vouchers/types/voucher.types'
import { QuantitativeNote } from '../../features/partners/statement-flow/QuantitativeNote'
import { VOUCHER_STATUS_BADGE } from '../../features/vouchers/voucher-status'
import { useNow } from '../../hooks/use-now'
import { formatCentsBRL, formatDate, formatDateTime } from '../../lib/format'
import { monthLabel } from '../reports/report-filters'
import { StructureFilteredNote } from '../../features/reports/StructureFilteredNote'
import type { HomeBlockId, HomeWidgetId } from './home-plan'
import {
  AWAITING_INVOICE_DAYS,
  AWAITING_INVOICE_PAGE,
  countPastCutoff,
  EXPIRING_DAYS,
  EXPIRING_PAGE,
  formatCount,
  olderThanDays,
  beforeNow,
  withinNextDays,
} from './home-metrics'
import {
  useHomeAging,
  useHomeScope,
  useHomeSeries,
  useHomeStatements,
  useHomeSummary,
  useHomeVouchers,
} from './use-home-data'

const labelClass = 'text-[10px] font-semibold uppercase tracking-wider text-text-muted'
const DASH = '—'
/** D-T16-12: o que um cartão do resumo diz quando o recorte não o deixa responder. */
const STRUCTURE_FILTERED_UNAVAILABLE = 'Indisponível com recorte de empresa/sala'
/**
 * PP-758/PP-829: a central limitada por vínculo a empresas/salas recebe
 * `structureFiltered` mesmo sem filtro nenhum no cabeçalho — "com recorte"
 * apontaria para um filtro que ela não escolheu.
 */
const MEMBERSHIP_SCOPED_UNAVAILABLE = 'Indisponível pelo vínculo da sua conta a empresas/salas'

/** O aviso de um cartão que `structureFiltered` não deixa responder. */
function useStructureFilteredUnavailable(structureFiltered: boolean): string | null {
  const { company, salesUnit } = useHomeScope()
  if (!structureFiltered) return null
  return company || salesUnit ? STRUCTURE_FILTERED_UNAVAILABLE : MEMBERSHIP_SCOPED_UNAVAILABLE
}

/**
 * Se o valor em R$ do resumo pode aparecer: a conta tem o acesso que a API
 * exige (PP-773) e a leitura não é ao vivo (`structureFiltered`, em que o
 * repasse vem `null`). O valor em si ainda pode faltar; quem chama confere.
 */
function useDashboardValueVisible(structureFiltered: boolean): boolean {
  const { can, isCentral } = usePermission()
  return hasDashboardValueAccess(can, isCentral) && !structureFiltered
}

/** Os grupos em que os widgets de um bloco aparecem, nesta ordem. */
const SUMMARY_WIDGETS: HomeWidgetId[] = [
  'issued',
  'consumed',
  'usageRate',
  'payoutMonth',
  'activeEstablishments',
  'pendingPayment',
]
const PENDING_WIDGETS: HomeWidgetId[] = ['awaitingInvoice', 'invoiceReceived', 'expiringVouchers']
const FROM_SUMMARY = new Set<HomeWidgetId>([
  'issued',
  'consumed',
  'usageRate',
  'payoutMonth',
  'activeEstablishments',
])

function Metric({
  label,
  value,
  note,
  href,
  pending = false,
}: {
  label: string
  value: string
  note?: ReactNode
  href?: string
  pending?: boolean
}) {
  const content = (
    <>
      <dt className={labelClass}>{label}</dt>
      <dd className="text-xl font-semibold text-text-base">
        {pending ? (
          <span role="status" aria-label={`Carregando ${label}`} className="text-text-muted">
            {DASH}
          </span>
        ) : (
          value
        )}
      </dd>
      {note && <dd className="text-[11px] font-bold text-text-muted">{note}</dd>}
    </>
  )
  return (
    <div>
      {href ? (
        <Link to={href} className="block rounded-xl hover:text-primary">
          {content}
        </Link>
      ) : (
        content
      )}
    </div>
  )
}

function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <span className="text-sm font-bold text-red-500">{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1 text-sm font-semibold text-primary cursor-pointer"
      >
        <RefreshCw size={14} aria-hidden="true" /> Tentar de novo
      </button>
    </div>
  )
}

function Section({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className={labelClass}>{title}</h3>
        {action}
      </div>
      {children}
    </div>
  )
}

const int = (n: number) => n.toLocaleString('pt-BR')

// ——— Indicadores do resumo do mês (GET /dashboard/summary) ———

function SummaryMetric({ id }: { id: HomeWidgetId }) {
  const { query, totals, structureFiltered } = useHomeSummary()
  const unavailable = useStructureFilteredUnavailable(structureFiltered)
  const valueVisible = useDashboardValueVisible(structureFiltered)
  const pending = query.isPending
  const t = totals
  switch (id) {
    case 'issued':
      return (
        // Decisão do dono (PP-25, 30/10): a mesma regra de Consumidos — só o
        // financeiro, com as emissões quantitativas à parte na nota.
        <Metric
          label="Vouchers emitidos"
          value={t ? int(t.financialIssuedCount) : DASH}
          note={
            t && t.quantitativeIssuedCount > 0 ? (
              <QuantitativeNote count={t.quantitativeIssuedCount} />
            ) : null
          }
          pending={pending}
        />
      )
    case 'consumed':
      return (
        <Metric
          label="Vouchers consumidos"
          value={t ? int(t.consumedCount) : DASH}
          note={
            t && t.quantitativeConsumedCount > 0 ? (
              <QuantitativeNote count={t.quantitativeConsumedCount} />
            ) : null
          }
          pending={pending}
        />
      )
    case 'usageRate':
      return (
        <Metric
          label="Taxa de uso"
          value={t && t.usageRate !== null ? formatCell('pct', t.usageRate / 100) : DASH}
          pending={pending}
        />
      )
    case 'payoutMonth':
      // D-T16-12: na leitura ao vivo a API manda o repasse `null` de propósito.
      // PP-829: sem acesso ao extrato detalhado ela o OMITE — traço, nunca
      // "R$ 0,00" (`totalDueCents` vem `null` do resumo nesse caso).
      return (
        <Metric
          label="Repasse do mês"
          value={
            t && valueVisible && t.totalDueCents !== null ? formatCentsBRL(t.totalDueCents) : DASH
          }
          note={unavailable}
          pending={pending}
        />
      )
    case 'activeEstablishments':
      // Com recorte de empresa/sala o summary ainda lista TODO estabelecimento
      // ativo do tenant (os de fora com contagem zero): a contagem seria a do
      // tenant inteiro ao lado de números recortados (review high PP-26).
      return (
        <Metric
          label="Estabelecimentos ativos"
          value={t && !structureFiltered ? int(t.establishmentCount.active) : DASH}
          note={unavailable ? unavailable : t ? inactiveNote(t.establishmentCount.inactive) : null}
          pending={pending}
        />
      )
    default:
      return null
  }
}

// ——— Indicadores do Operacional (GET /vouchers, a sala do contexto) ———

function VoucherCountMetric({ id }: { id: 'issued' | 'consumed' }) {
  const { period } = useHomeScope()
  const query = useHomeVouchers(
    id === 'issued' ? { period, limit: 1 } : { status: 'CONSUMED', period, limit: 1 },
  )
  const label = id === 'issued' ? 'Emitidos pela sala' : 'Consumidos na sala'
  if (query.isError) {
    return (
      <div>
        <dt className={labelClass}>{label}</dt>
        <dd>
          <Retry message="Falha ao carregar" onRetry={() => void query.refetch()} />
        </dd>
      </div>
    )
  }
  return (
    <Metric
      label={label}
      value={query.data ? int(query.data.total) : DASH}
      pending={query.isPending}
    />
  )
}

/**
 * Falha de leitura de um cartão: alerta com "Tentar de novo", nunca um "—"
 * que se confunde com "sem dado" (mesmo padrão de `VoucherCountMetric`).
 */
function MetricError({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <div>
      <dt className={labelClass}>{label}</dt>
      <dd>
        <Retry message="Falha ao carregar" onRetry={onRetry} />
      </dd>
    </div>
  )
}

const PENDING_PAYMENT_LABEL = 'Pendente de pagamento (todos os meses)'

function PendingPaymentMetric() {
  const query = useHomeStatements({ status: 'APPROVED', withTotals: true, limit: 1 })
  const sum = query.data?.totals?.sumCents
  // Não é do mês do cabeçalho: soma TODO extrato aprovado ainda não pago.
  if (query.isError) {
    return <MetricError label={PENDING_PAYMENT_LABEL} onRetry={() => void query.refetch()} />
  }
  return (
    <Metric
      label={PENDING_PAYMENT_LABEL}
      value={query.data ? (sum !== undefined ? formatCentsBRL(sum) : int(query.data.total)) : DASH}
      note={query.data && sum !== undefined ? `${int(query.data.total)} extratos aprovados` : null}
      href={financeQueueHref('APPROVED')}
      pending={query.isPending}
    />
  )
}

// ——— Pendências ———

function AwaitingInvoiceMetric({ canOpenQueue }: { canOpenQueue: boolean }) {
  const now = useNow()
  const query = useHomeStatements({
    status: 'PENDING_ATTACHMENT',
    sort: 'statusChangedAt',
    limit: AWAITING_INVOICE_PAGE,
  })
  const value = query.data
    ? formatCount(
        countPastCutoff(
          query.data.items,
          query.data.total,
          (s) => s.statusChangedAt,
          olderThanDays(now, AWAITING_INVOICE_DAYS),
        ),
      )
    : DASH
  const label = `Aguardando NF há mais de ${AWAITING_INVOICE_DAYS} dias`
  if (query.isError) return <MetricError label={label} onRetry={() => void query.refetch()} />
  return (
    <Metric
      label={label}
      value={value}
      href={canOpenQueue ? financeQueueHref('PENDING_ATTACHMENT') : undefined}
      pending={query.isPending}
    />
  )
}

function InvoiceReceivedMetric({ canOpenQueue }: { canOpenQueue: boolean }) {
  const query = useHomeStatements({ status: 'SUBMITTED', limit: 1 })
  const label = 'NF recebida aguardando análise'
  if (query.isError) return <MetricError label={label} onRetry={() => void query.refetch()} />
  return (
    <Metric
      label={label}
      value={query.data ? int(query.data.total) : DASH}
      href={canOpenQueue ? financeQueueHref('SUBMITTED') : undefined}
      pending={query.isPending}
    />
  )
}

function ExpiringVouchersMetric() {
  const now = useNow()
  const query = useHomeVouchers({
    status: ['ISSUED', 'AVAILABLE'],
    sort: 'expiresAt',
    limit: EXPIRING_PAGE,
  })
  const value = query.data
    ? formatCount(
        countPastCutoff(
          query.data.items,
          query.data.total,
          (v) => v.expiresAt,
          withinNextDays(now, EXPIRING_DAYS),
          beforeNow(now),
        ),
      )
    : DASH
  const label = `Vouchers a vencer em ${EXPIRING_DAYS} dias`
  if (query.isError) return <MetricError label={label} onRetry={() => void query.refetch()} />
  return <Metric label={label} value={value} href="/vouchers" pending={query.isPending} />
}

// ——— Aging, fila, mini-gráfico, listas ———

function AgingWidget() {
  const query = useHomeAging()
  return (
    <Section title="Extratos não pagos por idade">
      {query.isError ? (
        <Retry
          message="Não foi possível carregar as pendências."
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <StructureFilteredNote show={query.data?.structureFiltered} />
          <dl className="grid grid-cols-3 gap-4">
            {(query.data?.rows ?? [{ bucket: '0-30' }, { bucket: '31-60' }, { bucket: '60+' }]).map(
              (row) => (
                <Metric
                  key={row.bucket}
                  label={AGING_LABELS[row.bucket] ?? row.bucket}
                  value={'count' in row ? int(row.count) : DASH}
                  note={
                    'totalDueCents' in row && row.totalDueCents !== undefined
                      ? formatCentsBRL(row.totalDueCents)
                      : null
                  }
                  pending={query.isPending}
                />
              ),
            )}
          </dl>
        </>
      )}
    </Section>
  )
}

function StatusQueueWidget() {
  return (
    <Section title="Fila financeira">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {FINANCE_QUEUE_TABS.map((tab) => (
          <StatusCount
            key={tab.key}
            tabKey={tab.key}
            label={tab.label}
            statuses={[...tab.statuses]}
          />
        ))}
      </dl>
    </Section>
  )
}

function StatusCount({
  tabKey,
  label,
  statuses,
}: {
  tabKey: string
  label: string
  statuses: (typeof FINANCE_QUEUE_TABS)[number]['statuses'][number][]
}) {
  const query = useHomeStatements({
    status: statuses.length === 1 ? statuses[0] : statuses,
    limit: 1,
  })
  if (query.isError) {
    return (
      <div>
        <dt className={labelClass}>{label}</dt>
        <dd role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-red-500">Falha ao carregar</span>
          <button
            type="button"
            aria-label={`Tentar de novo: ${label}`}
            onClick={() => void query.refetch()}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary cursor-pointer"
          >
            <RefreshCw size={12} aria-hidden="true" /> Tentar de novo
          </button>
        </dd>
      </div>
    )
  }
  return (
    <Metric
      label={label}
      value={query.data ? int(query.data.total) : DASH}
      href={financeQueueHref(tabKey)}
      pending={query.isPending}
    />
  )
}

function MiniChartWidget() {
  const query = useHomeSeries()
  const points = (query.data ?? []).map((p) => ({
    label: monthLabel(p.period),
    values: { issued: p.issued, consumed: p.consumed },
  }))
  return (
    <Section title="Últimos 6 meses">
      {query.isError ? (
        <ChartError
          message="Não foi possível carregar a série."
          onRetry={() => void query.refetch()}
        />
      ) : query.isPending ? (
        <ChartLoading height={140} label="Carregando série" />
      ) : (
        <div className="flex flex-col gap-3">
          <LineSeries
            title="Emitidos e consumidos nos últimos 6 meses"
            points={points}
            series={[
              { key: 'issued', label: 'Emitidos' },
              { key: 'consumed', label: 'Consumidos' },
            ]}
            height={140}
            compact
          />
          {points.length > 0 && (
            <table className="w-full text-xs">
              <caption className="sr-only">Emitidos e consumidos por mês</caption>
              <thead>
                <tr className="text-text-muted">
                  <th scope="col" className="text-left font-semibold">
                    Mês
                  </th>
                  <th scope="col" className="text-right font-semibold">
                    Emitidos
                  </th>
                  <th scope="col" className="text-right font-semibold">
                    Consumidos
                  </th>
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.label} className="font-bold text-text-base">
                    <td>{p.label}</td>
                    <td className="text-right">{int(p.values.issued)}</td>
                    <td className="text-right">{int(p.values.consumed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </Section>
  )
}

function RecentBillingsWidget() {
  const { query, structureFiltered } = useHomeSummary()
  const rows = recentBillings(query.data?.establishments ?? [])
  // Na leitura ao vivo o repasse vem `null`, e sem acesso ao extrato
  // detalhado ele nem vem (PP-773): nada de "R$ 0,00" (PP-829).
  const showValue = useDashboardValueVisible(structureFiltered)
  return (
    <Section title="Faturamentos recentes">
      {query.isError && query.data === undefined ? (
        // Falha não é "nenhum faturamento".
        <Retry
          message="Não foi possível carregar os faturamentos."
          onRetry={() => void query.refetch()}
        />
      ) : query.isPending ? (
        <p role="status" className="text-sm font-bold text-text-muted">
          Carregando...
        </p>
      ) : rows.length === 0 ? (
        <p className="text-sm font-bold text-text-muted">Nenhum faturamento no período.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 text-sm font-bold">
              <span className="text-text-base">
                {row.name}
                {!row.active && <span className="ml-2 text-xs text-text-muted">(inativo)</span>}
              </span>
              <span className="text-text-muted">
                {formatDateTime(row.lastConsumptionAt)}
                {showValue &&
                  row.totalDueCents !== null &&
                  ` · ${formatCentsBRL(row.totalDueCents)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function RecentStatementsWidget() {
  const query = useHomeStatements({ sort: '-statusChangedAt', limit: 5 })
  const items = query.data?.items ?? []
  return (
    <Section title="Extratos mudados recentemente">
      {query.isError ? (
        <Retry
          message="Não foi possível carregar os extratos."
          onRetry={() => void query.refetch()}
        />
      ) : query.isPending ? (
        <p role="status" className="text-sm font-bold text-text-muted">
          Carregando...
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm font-bold text-text-muted">Nenhum extrato encontrado.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 text-sm font-bold">
              {s.establishment ? (
                <Link
                  to={`/financeiro/extratos/${s.establishment.id}/${s.period}`}
                  className="text-text-base hover:text-primary"
                >
                  {s.establishment.name} · {s.period}
                </Link>
              ) : (
                <span className="text-text-base">{s.period}</span>
              )}
              <span className="text-text-muted">
                {STATEMENT_STATUS_LABELS[s.status]} · {formatDate(s.statusChangedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function LatestVouchersWidget({ title }: { title: string }) {
  const query = useHomeVouchers({ sort: '-issuedAt', limit: 10 })
  const vouchers: Voucher[] = query.data?.items ?? []
  return (
    <Section
      title={title}
      action={
        // `status=ALL` (a aba "Todos" de Vouchers): a lista tem todos os status.
        <Link
          to="/vouchers?status=ALL"
          className="text-xs font-semibold text-primary hover:text-primary-hover"
        >
          Ver todos
        </Link>
      }
    >
      {query.isPending && (
        <p role="status" className="text-sm font-bold text-text-muted">
          Carregando vouchers...
        </p>
      )}
      {query.isError && (
        <Retry
          message="Não foi possível carregar os últimos vouchers."
          onRetry={() => void query.refetch()}
        />
      )}
      {query.isSuccess && vouchers.length === 0 && (
        <p className="text-sm font-bold text-text-muted">Nenhum voucher emitido ainda.</p>
      )}
      {query.isSuccess && vouchers.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-border/60 bg-surface">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border/60 bg-surface">
                {['Código', 'Status', 'Beneficiário', 'Emitido em'].map((h) => (
                  <th
                    key={h}
                    className="p-3 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-surface">
              {vouchers.map((voucher) => {
                const badge = VOUCHER_STATUS_BADGE[voucher.status] ?? {
                  tone: 'slate' as const,
                  label: voucher.status,
                }
                return (
                  <tr
                    key={voucher.id}
                    className="border-b border-border/40 last:border-none hover:bg-card/50 transition-colors"
                  >
                    <td className="p-3 font-mono text-xs font-semibold text-text-base">
                      {voucher.code || voucher.id.slice(0, 8)}
                    </td>
                    <td className="p-3">
                      <StatusBadge tone={badge.tone} label={badge.label} />
                    </td>
                    <td className="p-3 text-xs font-medium text-text-base">
                      {voucher.beneficiary?.name ?? voucher.beneficiaryName ?? DASH}
                    </td>
                    <td className="p-3 text-xs font-normal text-text-muted">
                      {formatDate(voucher.issuedAt)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}

function SummaryError() {
  const { query } = useHomeSummary()
  if (!query.isError) return null
  return (
    <Retry
      message="Não foi possível carregar o resumo do mês."
      onRetry={() => void query.refetch()}
    />
  )
}

/**
 * Os widgets de um bloco do Início, já sem repetição (`planHome`). Cada um
 * chama só a rota da flag que o liberou; consultas iguais entre widgets
 * (o resumo do mês, por exemplo) são uma só no cache.
 */
export function HomeWidgets({ block, widgets }: { block: HomeBlockId; widgets: HomeWidgetId[] }) {
  const { can } = usePermission()
  const { period } = useHomeScope()
  const has = (id: HomeWidgetId) => widgets.includes(id)
  const canOpenQueue = can('canReviewStatements')
  const summaryIds = SUMMARY_WIDGETS.filter(has)
  const pendingIds = PENDING_WIDGETS.filter(has)
  const usesSummary = widgets.some((id) => FROM_SUMMARY.has(id) && block !== 'operations')

  return (
    <>
      {summaryIds.length > 0 && (
        <Section title={`Resumo de ${monthLabel(period)}`}>
          {usesSummary && <SummaryError />}
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {summaryIds.map((id) =>
              id === 'pendingPayment' ? (
                <PendingPaymentMetric key={id} />
              ) : block === 'operations' && (id === 'issued' || id === 'consumed') ? (
                <VoucherCountMetric key={id} id={id} />
              ) : (
                <SummaryMetric key={id} id={id} />
              ),
            )}
          </dl>
        </Section>
      )}
      {has('aging') && <AgingWidget />}
      {has('miniChart') && <MiniChartWidget />}
      {pendingIds.length > 0 && (
        <Section title="Pendências">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {pendingIds.map((id) =>
              id === 'awaitingInvoice' ? (
                <AwaitingInvoiceMetric key={id} canOpenQueue={canOpenQueue} />
              ) : id === 'invoiceReceived' ? (
                <InvoiceReceivedMetric key={id} canOpenQueue={canOpenQueue} />
              ) : (
                <ExpiringVouchersMetric key={id} />
              ),
            )}
          </dl>
        </Section>
      )}
      {has('statusQueue') && <StatusQueueWidget />}
      {has('recentStatements') && <RecentStatementsWidget />}
      {has('recentBillings') && <RecentBillingsWidget />}
      {has('latestVouchers') && (
        <LatestVouchersWidget
          title={block === 'operations' ? 'Últimos vouchers da sala' : 'Últimos vouchers'}
        />
      )}
    </>
  )
}
