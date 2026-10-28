import { formatCentsBRL } from '../../lib/format'

/** Rótulo único de voucher quantitativo (cortesia): contado, nunca somado. */
export const COURTESY_LABEL = 'Cortesia'

/** Lê a flag aceitando os dois nomes (API: `quantitativeReference`; extrato: Snapshot). */
export function isQuantitativeVoucher(voucher?: {
  quantitativeReference?: boolean | null
  quantitativeReferenceSnapshot?: boolean | null
}): boolean {
  return voucher?.quantitativeReference === true || voucher?.quantitativeReferenceSnapshot === true
}

/**
 * Valor de um voucher para exibição. Referência quantitativa mostra "Cortesia"
 * (nunca "R$ 0,00"); os demais, o valor em reais a partir dos centavos.
 * `quantitativeReference` ausente = voucher comum.
 */
export function formatVoucherValue({
  valueCents,
  quantitativeReference,
}: {
  valueCents?: number | null
  quantitativeReference?: boolean | null
}): string {
  return quantitativeReference === true ? COURTESY_LABEL : formatCentsBRL(valueCents)
}
