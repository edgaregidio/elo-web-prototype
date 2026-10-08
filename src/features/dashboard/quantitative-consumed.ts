import { formatQuantitativeCount } from '../vouchers/voucher-value'
import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

/**
 * A nota "+ Q quantitativos" do card "Vouchers Consumidos" (PP-95), somando
 * `quantitativeConsumedCount` dos estabelecimentos. O número do card continua
 * sendo só os consumos com valor (`consumedCount`). `null` com Q = 0 ou numa
 * API anterior ao PP-94, que não envia o campo.
 */
export function quantitativeConsumedNote(
  establishments: EstablishmentDashboardSummary[],
): string | null {
  const total = establishments.reduce(
    (sum, entry) => sum + (entry.quantitativeConsumedCount ?? 0),
    0,
  )
  const label = formatQuantitativeCount(total)
  return label ? `+ ${label}` : null
}
