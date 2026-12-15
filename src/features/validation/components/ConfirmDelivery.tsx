import { ClipboardCheck, Loader2 } from 'lucide-react'
import { BENEFICIARY_KIND_LABELS } from '../../beneficiaries/types/beneficiary.types'
import { formatDate } from '../../../lib/format'
import { formatPartnerVoucherValue, isQuantitativeVoucher } from '../../vouchers/voucher-value'
import { useConsumeVoucher } from '../hooks/use-consume-voucher'
import type { ReadVoucherDetails, ReadVoucherResult, ScanInput } from '../types/validation.types'
import { useStepShortcuts } from '../use-step-shortcuts'
import { Key, ShortcutHint } from './ShortcutHint'
import { VoucherCode } from '../../vouchers/components/VoucherCode'
import { Row } from './ValidationResult'

export const NOTHING_CONSUMED_TEXT =
  'Nada foi consumido ainda. Confira o brinde e o cliente e confirme a entrega.'
export const MAYBE_RECORDED_TEXT =
  'A entrega pode ter sido registrada. Confirme de novo para conferir: não é consumido duas vezes.'

interface ConfirmDeliveryProps {
  scan: ScanInput
  /** O voucher devolvido pela leitura (`voucher_details`). */
  voucher: ReadVoucherDetails
  /** A baixa respondeu (qualquer `outcome`): quem chama mostra o resultado. */
  onResult: (result: ReadVoucherResult) => void
  /** "Cancelar": não chama a API. */
  onCancel: () => void
}

/**
 * Conferência antes da baixa (PP-618). Só "Confirmar entrega" consome
 * (`CONSUME`); "Cancelar" não chama nada e o voucher fica como estava.
 */
export function ConfirmDelivery({ scan, voucher, onResult, onCancel }: ConfirmDeliveryProps) {
  const { mutate, isPending, maybeRecorded } = useConsumeVoucher(scan, voucher)

  const confirm = () => {
    if (!isPending) mutate(undefined, { onSuccess: onResult })
  }
  // Enter confirma, Esc cancela; com a baixa em voo nenhum dos dois age.
  useStepShortcuts({ onEnter: confirm, onEscape: onCancel, enabled: !isPending })

  const benefit = voucher.benefit?.name ?? voucher.benefitName
  const beneficiary = voucher.beneficiary?.name ?? voucher.beneficiaryName
  const client = beneficiary
    ? voucher.beneficiaryKind
      ? `${BENEFICIARY_KIND_LABELS[voucher.beneficiaryKind]} · ${beneficiary}`
      : beneficiary
    : undefined

  return (
    <section
      aria-label="Conferência da entrega"
      className="rounded-3xl border border-border bg-card p-4 sm:p-6 shadow-sm flex flex-col gap-6"
    >
      <div className="flex items-start gap-4">
        <div className="w-14 h-14 rounded-full flex items-center justify-center shrink-0 bg-primary/10 text-primary">
          <ClipboardCheck size={28} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-text-base break-words">
            Confira antes de entregar
          </h2>
          <p role="status" className="text-sm font-medium text-text-muted mt-1">
            {maybeRecorded ? MAYBE_RECORDED_TEXT : NOTHING_CONSUMED_TEXT}
          </p>
        </div>
      </div>

      <dl>
        {benefit && <Row label="Brinde" value={benefit} />}
        {voucher.code && (
          <Row label="Código" value={<VoucherCode code={voucher.code} copyable={false} />} />
        )}
        {client && <Row label="Cliente" value={client} />}
        {voucher.valueSnapshotCents !== undefined && voucher.valueSnapshotCents !== null && (
          <Row
            label="Valor"
            value={formatPartnerVoucherValue({
              valueCents: voucher.valueSnapshotCents,
              quantitativeReference: isQuantitativeVoucher(voucher),
            })}
          />
        )}
        {voucher.issuedAt && <Row label="Data de emissão" value={formatDate(voucher.issuedAt)} />}
        {voucher.expiresAt && (
          <Row label="Data de vencimento" value={formatDate(voucher.expiresAt)} />
        )}
      </dl>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          disabled={isPending}
          data-primary-action
          onClick={confirm}
          className="min-h-11 rounded-full bg-primary text-white hover:bg-primary-hover disabled:opacity-60 py-3 px-6 font-semibold uppercase inline-flex items-center justify-center gap-2"
        >
          {isPending && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
          Confirmar entrega
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={onCancel}
          className="min-h-11 rounded-full border border-border bg-card text-text-base hover:bg-page disabled:opacity-60 py-3 px-6 font-semibold uppercase"
        >
          Cancelar
        </button>
        <ShortcutHint>
          <Key>Enter</Key> confirma a entrega · <Key>Esc</Key> cancela
        </ShortcutHint>
      </div>
    </section>
  )
}
