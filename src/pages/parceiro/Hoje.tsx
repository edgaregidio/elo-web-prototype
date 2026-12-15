import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { PageHeader } from '../../components/@core/PageHeader'
import { PaginationControl } from '../../components/common/PaginationControl'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { summarizeToday } from '../../features/partner/today/use-today-summary'
import { TicketRow } from '../../features/partner/today/TicketRow'
import { TODAY_PAGE_SIZE, useTodayVouchers } from '../../features/partner/today/use-today-vouchers'
import { formatCentsBRL } from '../../lib/format'
import { normalizeError } from '../../lib/errors'

function TodaySummaryBar({ summary }: { summary: ReturnType<typeof summarizeToday> }) {
  return (
    <p className="text-sm font-semibold text-text-base" aria-live="polite">
      {summary.count} {summary.count === 1 ? 'check-in' : 'check-ins'}
      {summary.totalCents !== undefined && (
        <span> · Total do dia {formatCentsBRL(summary.totalCents)}</span>
      )}
    </p>
  )
}

/**
 * `/parceiro/hoje` (PP-524): os check-ins do dia, do mais recente ao mais
 * antigo, com a hora de consumo. Filtro, ordem e paginação são do servidor.
 */
export function Hoje() {
  const { can } = usePermission()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(TODAY_PAGE_SIZE)
  const { data, isPending, isError, error, refetch, isFetching } = useTodayVouchers(page, limit)
  // A lista pode encolher com a página aberta (outro caixa, tamanho da página): volta à última que existe.
  const lastPage = data ? Math.max(1, Math.ceil(data.total / limit)) : 1
  if (page > lastPage) setPage(lastPage)

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: PARTNER_HOME }, { label: 'Hoje' }]}
        title="Validados hoje"
        subtitle="Os check-ins do dia, do mais recente ao mais antigo."
      />
      {isPending ? (
        <div role="status" className="flex items-center gap-2 text-sm text-text-muted">
          <Loader2 className="animate-spin" size={18} aria-hidden="true" />
          Carregando os check-ins de hoje…
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-4"
        >
          <p className="text-sm font-bold text-red-800 dark:text-red-400">
            {normalizeError(error).message}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="min-h-11 rounded-full bg-primary px-6 py-2 font-semibold uppercase text-white hover:bg-primary-hover disabled:opacity-45"
          >
            Tentar novamente
          </button>
        </div>
      ) : data.total === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-text-muted">
          Nenhum check-in hoje
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <TodaySummaryBar summary={summarizeToday(data, can('canViewMonthlyHistory'))} />
          <ul aria-label="Check-ins de hoje" className="flex flex-col gap-2">
            {data.items.map((voucher) => (
              <TicketRow key={voucher.id} voucher={voucher} />
            ))}
          </ul>
          <PaginationControl
            total={data.total}
            page={page}
            limit={limit}
            onPageChange={setPage}
            onLimitChange={(next) => {
              setLimit(next)
              setPage(1)
            }}
          />
        </div>
      )}
    </div>
  )
}
