import { formatDate } from '../../../lib/format'
import { BENEFICIARY_KIND_LABELS } from '../../beneficiaries/types/beneficiary.types'
import { formatPartnerVoucherValue, isQuantitativeVoucher } from '../../vouchers/voucher-value'
import { resolveOutcomeCopy } from '../outcomes'
import type { BatchItem } from './batch-queue-store'

interface BatchResultProps {
  /** Itens com resposta do `CONSUME` (`status: 'done'`). */
  items: readonly BatchItem[]
  /** Itens sem resposta definitiva (`uncertain`): os únicos que valem reenvio. */
  pendingCount: number
  retrying?: boolean
  onRetryPending: () => void
  onConclude: () => void
}

function Line({ item }: { item: BatchItem }) {
  const { voucher, result } = item
  if (!result) return null
  const copy = resolveOutcomeCopy({
    outcome: result.outcome,
    rejection_reason: result.rejection_reason,
    voucherStatus: result.voucher?.status,
  })
  const benefit = voucher.benefit?.name ?? voucher.benefitName ?? 'Brinde'
  const beneficiary = voucher.beneficiary?.name ?? voucher.beneficiaryName
  const client = beneficiary
    ? voucher.beneficiaryKind
      ? `${BENEFICIARY_KIND_LABELS[voucher.beneficiaryKind]} · ${beneficiary}`
      : beneficiary
    : undefined
  const accepted = result.outcome === 'SUCCESS'
  return (
    <li
      data-outcome={result.outcome}
      className="rounded-2xl border border-border bg-card p-3 flex flex-col gap-1"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 break-words text-sm font-semibold text-text-base">{benefit}</span>
        <span className="shrink-0 text-sm font-bold text-text-base">
          {formatPartnerVoucherValue({
            valueCents: voucher.valueSnapshotCents,
            quantitativeReference: isQuantitativeVoucher(voucher),
          })}
        </span>
      </div>
      {client && <span className="text-sm text-text-muted break-words">{client}</span>}
      <span
        className={`text-sm font-bold ${
          accepted ? 'text-green-800 dark:text-green-400' : 'text-red-800 dark:text-red-400'
        }`}
      >
        {copy.title}
      </span>
      {!accepted && <span className="text-xs text-text-muted">{copy.subtitle}</span>}
      {accepted && result.replayed && voucher.consumedAt && (
        <span className="text-xs text-text-muted">
          Já registrado em {formatDate(voucher.consumedAt)}
        </span>
      )}
    </li>
  )
}

/**
 * Resultado do lote item a item (PP-744): "Validados" (`SUCCESS`, inclusive
 * `replayed`) e "Recusados" (demais `outcome`). A recusa é definitiva — repetir
 * a chave devolveria o mesmo —, então só os itens sem resposta têm reenvio.
 */
export function BatchResult({
  items,
  pendingCount,
  retrying = false,
  onRetryPending,
  onConclude,
}: BatchResultProps) {
  const validated = items.filter((item) => item.result?.outcome === 'SUCCESS')
  const refused = items.filter((item) => item.result && item.result.outcome !== 'SUCCESS')
  if (items.length === 0 && pendingCount === 0) return null
  return (
    <section aria-label="Resultado do lote" className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-text-base">Validados ({validated.length})</h2>
          <ul className="flex flex-col gap-2">
            {validated.map((item) => (
              <Line key={item.id} item={item} />
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-text-base">Recusados ({refused.length})</h2>
          <ul className="flex flex-col gap-2">
            {refused.map((item) => (
              <Line key={item.id} item={item} />
            ))}
          </ul>
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        {pendingCount > 0 && (
          <button
            type="button"
            disabled={retrying}
            onClick={onRetryPending}
            className="min-h-11 rounded-full bg-primary px-6 py-3 font-semibold uppercase text-white hover:bg-primary-hover disabled:opacity-45"
          >
            Tentar novamente os pendentes
          </button>
        )}
        <button
          type="button"
          data-primary-action
          onClick={onConclude}
          className="min-h-11 rounded-full border border-border bg-card px-6 py-3 font-semibold uppercase text-text-base hover:bg-surface"
        >
          Concluir
        </button>
      </div>
    </section>
  )
}
