import { formatDate } from '../../../lib/format'
import { BENEFICIARY_KIND_LABELS } from '../../beneficiaries/types/beneficiary.types'
import { formatVoucherValue, isQuantitativeVoucher } from '../../vouchers/voucher-value'
import { resolveOutcomeCopy } from '../outcomes'
import type { BatchItem, BatchItemStatus } from './batch-queue-store'

const STATUS_LABELS: Record<BatchItemStatus, string> = {
  queued: 'Na fila',
  sending: 'Enviando…',
  uncertain: 'Pode ter sido registrado',
  done: 'Concluído',
}

interface BatchQueueProps {
  items: readonly BatchItem[]
  /** Último item adicionado: fica destacado. */
  highlightId?: string | null
  /** Sem o callback não há botão "Remover". */
  onRemove?: (item: BatchItem) => void
}

/** Lista da fila do lote (PP-741), na ordem de leitura. */
export function BatchQueue({ items, highlightId = null, onRemove }: BatchQueueProps) {
  if (items.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-text-muted">
        A fila está vazia. Leia o QR de cada voucher: os aprovados entram aqui, na ordem da leitura.
      </p>
    )
  }
  return (
    <ol aria-label="Fila do lote" className="flex flex-col gap-2">
      {items.map((item) => {
        const { voucher } = item
        const benefit = voucher.benefit?.name ?? voucher.benefitName
        const beneficiary = voucher.beneficiary?.name ?? voucher.beneficiaryName
        const client = beneficiary
          ? voucher.beneficiaryKind
            ? `${BENEFICIARY_KIND_LABELS[voucher.beneficiaryKind]} · ${beneficiary}`
            : beneficiary
          : undefined
        return (
          <li
            key={item.id}
            data-highlight={item.id === highlightId ? 'true' : undefined}
            className={`rounded-2xl border bg-card p-3 flex flex-col gap-1 ${
              item.id === highlightId ? 'border-primary' : 'border-border'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-words text-sm font-black text-text-base">
                {benefit ?? 'Brinde'}
              </span>
              <span className="shrink-0 text-sm font-bold text-text-base">
                {formatVoucherValue({
                  valueCents: voucher.valueSnapshotCents,
                  quantitativeReference: isQuantitativeVoucher(voucher),
                })}
              </span>
            </div>
            {client && <span className="text-sm text-text-muted break-words">{client}</span>}
            <div className="flex items-center justify-between gap-3 text-xs text-text-muted">
              <span>{voucher.expiresAt ? `Vence em ${formatDate(voucher.expiresAt)}` : ''}</span>
              <span className="font-black uppercase tracking-widest">
                {item.result
                  ? resolveOutcomeCopy({
                      outcome: item.result.outcome,
                      rejection_reason: item.result.rejection_reason,
                      voucherStatus: item.result.voucher?.status,
                    }).title
                  : STATUS_LABELS[item.status]}
              </span>
            </div>
            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(item)}
                aria-label={`Remover ${benefit ?? 'brinde'}${client ? ` de ${client}` : ''} da fila`}
                className="mt-1 min-h-11 self-start rounded-full border border-border bg-card px-4 text-xs font-black uppercase text-text-base hover:bg-page"
              >
                Remover
              </button>
            )}
          </li>
        )
      })}
    </ol>
  )
}
