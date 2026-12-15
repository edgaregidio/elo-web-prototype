import { AlertCircle, Ban, CheckCircle2, Clock, MapPinOff, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { BENEFICIARY_KIND_LABELS } from '../../beneficiaries/types/beneficiary.types'
import { formatDate } from '../../../lib/format'
import { formatPartnerVoucherValue, isQuantitativeVoucher } from '../../vouchers/voucher-value'
import { useStepShortcuts } from '../use-step-shortcuts'
import { Key, ShortcutHint } from './ShortcutHint'
import { VoucherCode } from '../../vouchers/components/VoucherCode'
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
  // Contraste >= 4.5:1 sobre o tom de 10% em cima do card, claro e escuro (PP-557).
  // Antes: green-600 2,83 / amber-600 2,75 / red-500 3,17 no claro.
  success: 'bg-green-500/10 text-green-800 dark:text-green-400',
  warning: 'bg-amber-500/10 text-amber-800 dark:text-amber-400',
  danger: 'bg-red-500/10 text-red-800 dark:text-red-400',
}

export function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1 py-2 border-b border-border/50 last:border-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <dt className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-sm font-bold text-text-base sm:text-right">
        {value}
      </dd>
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
  /** Aviso transitório do lote (PP-741): só o motivo, sem dados, botão nem atalhos. */
  compact?: boolean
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
  compact = false,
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

  // Enter e Esc fazem a única ação da etapa: concluir a entrega ou tentar de novo.
  const primary = compact ? undefined : isSuccess ? (lookup ? undefined : onConclude) : onRetry
  useStepShortcuts({
    onEnter: () => primary?.(),
    onEscape: () => primary?.(),
    enabled: Boolean(primary),
  })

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

  if (compact) {
    return (
      <section
        role="status"
        data-outcome={result.outcome}
        className="rounded-2xl border border-border bg-card p-3 flex items-start gap-3"
      >
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${TONES[copy.tone]}`}
        >
          <Icon size={20} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-text-base break-words">{copy.title}</h2>
          <p className="text-sm font-medium text-text-muted">{copy.subtitle}</p>
          {!copy.hidesVoucher && benefit && (
            <p className="text-sm font-bold text-text-base break-words">{benefit}</p>
          )}
        </div>
      </section>
    )
  }

  return (
    <section
      role="status"
      data-outcome={result.outcome}
      className="rounded-3xl border border-border bg-card p-4 sm:p-6 shadow-sm flex flex-col gap-6"
    >
      <div className="flex items-start gap-4">
        <div
          className={`w-14 h-14 rounded-full flex items-center justify-center shrink-0 ${TONES[copy.tone]}`}
        >
          <Icon size={28} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-text-base break-words">
            {copy.title}
          </h2>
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
          {code && <Row label="Código" value={<VoucherCode code={code} copyable={false} />} />}
          {client && <Row label="Cliente" value={client} />}
          {cents !== undefined && cents !== null && (
            <Row
              label="Valor"
              value={formatPartnerVoucherValue({ valueCents: cents, quantitativeReference: quantitative })}
            />
          )}
          {details?.issuedAt && (
            <Row label="Data de emissão" value={formatDate(details.issuedAt)} />
          )}
          {details?.expiresAt && (
            <Row label="Data de vencimento" value={formatDate(details.expiresAt)} />
          )}
          {details?.consumedAt && (
            <Row label="Data de utilização" value={formatDate(details.consumedAt)} />
          )}
        </dl>
      )}

      {children}

      {isSuccess ? (
        !lookup &&
        onConclude && (
          <button
            type="button"
            data-primary-action
            onClick={onConclude}
            className="min-h-11 rounded-full bg-primary text-white hover:bg-primary-hover py-3 px-6 font-semibold uppercase"
          >
            Concluir entrega
          </button>
        )
      ) : (
        <button
          type="button"
          data-primary-action
          onClick={onRetry}
          className="min-h-11 rounded-full border border-border bg-card text-text-base hover:bg-page py-3 px-6 font-semibold uppercase"
        >
          Tentar novamente
        </button>
      )}

      {primary && (
        <ShortcutHint>
          <Key>Enter</Key> ou <Key>Esc</Key>{' '}
          {isSuccess ? 'conclui e libera o campo' : 'volta ao campo'}
        </ShortcutHint>
      )}
    </section>
  )
}
