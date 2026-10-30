import { formatCentsBRL } from '../../lib/format'
import type { Voucher } from './types/voucher.types'

/**
 * A regra única da web para o voucher de referência quantitativa (PP-94,
 * PP-95): brinde sem valor financeiro, que aparece sem valor — nunca
 * "R$ 0,00" — e é contado à parte, fora de toda soma.
 *
 * O critério é só o campo que a API envia. Deduzir de `valueSnapshotCents === 0`
 * marcaria como cortesia um dado legado com valor zero.
 */
export function isQuantitativeVoucher(voucher: Pick<Voucher, 'quantitativeReference'>): boolean {
  return voucher.quantitativeReference === true
}

/** A mesma regra para o benefício (`Benefit` ou o `BenefitSummary` do voucher). */
export function isQuantitativeBenefit(benefit: { quantitativeReference?: boolean }): boolean {
  return benefit.quantitativeReference === true
}

/** O valor do voucher para uma célula: "—" para quantitativo, reais para o resto. */
export function formatVoucherValue(
  voucher: Pick<Voucher, 'quantitativeReference' | 'valueSnapshotCents'>,
): string {
  if (isQuantitativeVoucher(voucher)) return '—'
  return formatCentsBRL(voucher.valueSnapshotCents)
}

/**
 * "1 quantitativo" / "N quantitativos", ou `null` quando não há nenhum — quem
 * mostra a contagem omite a parte inteira nesse caso.
 */
export function formatQuantitativeCount(count: number): string | null {
  if (count <= 0) return null
  return count === 1 ? '1 quantitativo' : `${count.toLocaleString('pt-BR')} quantitativos`
}
