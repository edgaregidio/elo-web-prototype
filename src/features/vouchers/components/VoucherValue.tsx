import type { Voucher } from '../types/voucher.types'
import { formatVoucherValue, isQuantitativeVoucher } from '../voucher-value'
import { QuantitativeBadge } from './QuantitativeBadge'

/** Célula de valor: "—" com o selo para quantitativo, reais para o resto. */
export function VoucherValue({
  voucher,
}: {
  voucher: Pick<Voucher, 'quantitativeReference' | 'valueSnapshotCents'>
}) {
  if (!isQuantitativeVoucher(voucher)) return <>{formatVoucherValue(voucher)}</>
  return (
    <span className="inline-flex items-center gap-2">
      <span>{formatVoucherValue(voucher)}</span>
      <QuantitativeBadge />
    </span>
  )
}
