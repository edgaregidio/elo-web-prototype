import { MiniMetric } from '../../../components/detail/MiniMetric'
import { formatCentsBRL } from '../../../lib/format'
import type { StatementDetail } from '../../statements/types/statement.types'
import { TOTALS_REQUIRE_ADMIN } from './restriction-texts'

/** Contagem da API; chave ausente vira "—", nunca 0 ("ausente ≠ zero"). */
function count(value: number | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '—'
}

/** Dinheiro da API em centavos; chave ausente vira "—", nunca `R$ 0,00`. */
function money(cents: number | undefined): string {
  return typeof cents === 'number' && Number.isFinite(cents) ? formatCentsBRL(cents) : '—'
}

/**
 * Os números do extrato (PP-573), todos como a API os devolve: o `totalDueCents`
 * é o da resposta, nunca `consumedTotalCents + exceptionsTotalCents` somado aqui.
 * As contagens aparecem sempre; os valores só com `showValues`
 * (`canViewMonthlyHistory`) — sem a permissão eles nem entram no DOM e no lugar
 * fica o aviso `TOTALS_REQUIRE_ADMIN` (PP-645).
 */
export function StatementTotals({
  detail,
  showValues,
}: {
  detail: StatementDetail
  showValues: boolean
}) {
  return (
    <section aria-label="Totais do extrato" className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-slot="statement-counts">
        <MiniMetric label="Check-ins" value={count(detail.consumedCount)} />
        <MiniMetric label="Cortesias" value={count(detail.quantitativeCount)} />
        <MiniMetric label="Exceções aprovadas" value={count(detail.exceptionsApprovedCount)} />
        <MiniMetric label="Exceções em aberto" value={count(detail.exceptionsOpenedCount)} />
      </div>
      {!showValues && (
        <p role="note" className="text-sm font-bold text-text-muted">
          {TOTALS_REQUIRE_ADMIN}
        </p>
      )}
      {showValues && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-slot="statement-values">
          <MiniMetric label="Total consumido" value={money(detail.consumedTotalCents)} />
          <MiniMetric label="Total de exceções" value={money(detail.exceptionsTotalCents)} />
          <MiniMetric label="Total devido" value={money(detail.totalDueCents)} highlight />
        </div>
      )}
    </section>
  )
}
