import { formatQuantitativeCount } from '../vouchers/voucher-value'
import { quantitativeIssuedOf } from './summarize-dashboard'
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

/**
 * A nota "+ Q quantitativos" do card "Vouchers Emitidos": decisão do dono
 * (30/10) — Emitidos segue a regra de Consumidos, o número é só o financeiro
 * (`financialIssuedCount`) e as emissões quantitativas vão à parte. `null` com
 * Q = 0 ou numa API anterior ao PP-94.
 */
export function quantitativeIssuedNote(
  establishments: EstablishmentDashboardSummary[],
): string | null {
  const total = establishments.reduce((sum, entry) => sum + quantitativeIssuedOf(entry), 0)
  const label = formatQuantitativeCount(total)
  return label ? `+ ${label}` : null
}
