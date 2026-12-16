import { Link } from 'react-router-dom'
import { BENEFICIARY_KIND_LABELS } from '../../beneficiaries/types/beneficiary.types'
import { VoucherCode } from '../../vouchers/components/VoucherCode'
import type { Voucher } from '../../vouchers/types/voucher.types'
import { formatPartnerVoucherValue, isQuantitativeVoucher } from '../../vouchers/voucher-value'
import { formatTimeSaoPaulo } from './day-bounds'

/**
 * Uma linha de "Hoje" (PP-524): hora de **consumo** (não a de emissão), casal,
 * benefício e valor. O código só aparece quando a API o envia (PP-593).
 */
export function TicketRow({ voucher }: { voucher: Voucher }) {
  const benefit = voucher.benefit?.name ?? voucher.benefitName
  const beneficiary = voucher.beneficiary?.name ?? voucher.beneficiaryName
  const client = beneficiary
    ? voucher.beneficiaryKind
      ? `${BENEFICIARY_KIND_LABELS[voucher.beneficiaryKind]} · ${beneficiary}`
      : beneficiary
    : undefined
  return (
    <li>
      <Link
        to={`/parceiro/vouchers/${encodeURIComponent(voucher.id)}`}
        state={{ from: '/parceiro/hoje' }}
        className="flex min-h-11 items-center gap-4 rounded-2xl border border-border bg-card p-3 hover:bg-surface"
      >
        <time
          dateTime={voucher.consumedAt ?? undefined}
          className="shrink-0 text-lg font-semibold tabular-nums text-text-base"
        >
          {formatTimeSaoPaulo(voucher.consumedAt)}
        </time>
        <span className="flex min-w-0 flex-1 flex-col">
          {client && (
            <span className="break-words text-sm font-semibold text-text-base">{client}</span>
          )}
          <span className="break-words text-sm text-text-muted">{benefit ?? 'Brinde'}</span>
          {voucher.code && <VoucherCode code={voucher.code} copyable={false} />}
        </span>
        <span className="shrink-0 text-sm font-bold text-text-base">
          {formatPartnerVoucherValue({
            valueCents: voucher.valueSnapshotCents,
            quantitativeReference: isQuantitativeVoucher(voucher),
          })}
        </span>
      </Link>
    </li>
  )
}
