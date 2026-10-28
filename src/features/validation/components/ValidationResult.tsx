import { AlertCircle, Ban, CheckCircle2, Clock, MapPinOff, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { BENEFICIARY_KIND_LABELS } from '../../beneficiaries/types/beneficiary.types'
import { formatDate } from '../../../lib/format'
import { formatVoucherValue, isQuantitativeVoucher } from '../../vouchers/voucher-value'
import { resolveOutcomeCopy, type OutcomeIcon, type OutcomeTone } from '../outcomes'
import type { ReadVoucherResult } from '../types/validation.types'

const ICONS: Record<OutcomeIcon, typeof Ban> = {
  check: CheckCircle2,
  alert: AlertCircle,
  clock: Clock,
  'map-pin-off': MapPinOff,
  ban: Ban,
  x: XCircle,
}

const TONES: Record<OutcomeTone, string> = {
  success: 'bg-green-500/10 text-green-600',
  warning: 'bg-amber-500/10 text-amber-600',
  danger: 'bg-red-500/10 text-red-500',
}

export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 border-b border-border/50 last:border-0">
      <dt className="text-[10px] font-black uppercase tracking-widest text-text-muted">{label}</dt>
      <dd className="text-sm font-bold text-text-base text-right">{value}</dd>
    </div>
  )
}

interface ValidationResultProps {
  result: ReadVoucherResult
  /** Recusa: "Tentar novamente". */
  onRetry: () => void
  /** Sucesso: "Concluir entrega". Sem o callback o botão não aparece (a conferência liga: PP-618). */
  onConclude?: () => void
  /** Consulta sem baixa (PP-672): `SUCCESS` é "Disponível para entrega" e não há botão de baixa. */
  lookup?: boolean
  /** Rodapé extra opcional. */
  children?: ReactNode
}

/**
 * Resultado da leitura (PP-616): uma variante por `outcome`, sem nova chamada à
 * API. Mostra só o que a API enviou; `WRONG_ESTABLISHMENT` e `UNKNOWN_CODE`
 * nunca exibem dados do voucher.
 */
export function ValidationResult({
  result,
  onRetry,
  onConclude,
  lookup,
  children,
}: ValidationResultProps) {
  const copy = resolveOutcomeCopy({
    outcome: result.outcome,
    rejection_reason: result.rejection_reason,
    voucherStatus: result.voucher?.status ?? result.voucher_details?.status,
    lookup,
  })
  const Icon = ICONS[copy.icon]
  const isSuccess = result.outcome === 'SUCCESS'

  const details = copy.hidesVoucher ? undefined : result.voucher_details
  const summary = copy.hidesVoucher ? undefined : result.voucher
  const benefit = details?.benefit?.name ?? details?.benefitName ?? summary?.benefit_name
  const cents = details?.valueSnapshotCents ?? summary?.value_snapshot
  const quantitative = isQuantitativeVoucher(details) || summary?.quantitative_reference === true
  const code = details?.code ?? summary?.code
  const beneficiary = details?.beneficiary?.name ?? details?.beneficiaryName
  const client = beneficiary
    ? details?.beneficiaryKind
      ? `${BENEFICIARY_KIND_LABELS[details.beneficiaryKind]} · ${beneficiary}`
      : beneficiary
    : undefined
  const hasData = Boolean(benefit || client || details || summary)

  return (
    <section
      role="status"
      data-outcome={result.outcome}
      className="rounded-3xl border border-border bg-card p-6 shadow-sm flex flex-col gap-6"
    >
      <div className="flex items-start gap-4">
        <div className={`w-14 h-14 rounded-full flex items-center justify-center shrink-0 ${TONES[copy.tone]}`}>
          <Icon size={28} aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-2xl font-black text-text-base">{copy.title}</h2>
          <p className="text-sm font-medium text-text-muted mt-1">{copy.subtitle}</p>
        </div>
      </div>

      {copy.hidesVoucher && copy.guidance && (
        <p className="rounded-2xl bg-page/50 border border-border/50 p-4 text-sm text-text-muted">
          {copy.guidance}
        </p>
      )}

      {!copy.hidesVoucher && hasData && (
        <dl>
          {benefit && <Row label="Brinde" value={benefit} />}
          {code && <Row label="Código" value={code} />}
          {client && <Row label="Cliente" value={client} />}
          {cents !== undefined && cents !== null && (
            <Row
              label="Valor"
              value={formatVoucherValue({ valueCents: cents, quantitativeReference: quantitative })}
            />
          )}
          {details?.issuedAt && <Row label="Data de emissão" value={formatDate(details.issuedAt)} />}
          {details?.expiresAt && <Row label="Data de vencimento" value={formatDate(details.expiresAt)} />}
          {details?.consumedAt && <Row label="Data de utilização" value={formatDate(details.consumedAt)} />}
        </dl>
      )}

      {children}

      {isSuccess
        ? !lookup &&
          onConclude && (
            <button
              type="button"
              onClick={onConclude}
              className="rounded-full bg-primary text-white hover:bg-primary-hover py-3 px-6 font-black uppercase"
            >
              Concluir entrega
            </button>
          )
        : (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-full border border-border bg-card text-text-base hover:bg-page py-3 px-6 font-black uppercase"
            >
              Tentar novamente
            </button>
          )}
    </section>
  )
}
