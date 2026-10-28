import type { ValidationOutcome } from './types/validation.types'

export type OutcomeTone = 'success' | 'warning' | 'danger'
export type OutcomeIcon = 'check' | 'alert' | 'clock' | 'map-pin-off' | 'ban' | 'x'

export interface OutcomeCopy {
  title: string
  subtitle: string
  tone: OutcomeTone
  icon: OutcomeIcon
  /** Só `WRONG_ESTABLISHMENT` e `UNKNOWN_CODE`: a API não descreve o voucher. */
  hidesVoucher: boolean
  /** Orientação mostrada no lugar dos dados quando o voucher não é descrito. */
  guidance?: string
}

/** Textos do app (`ScanResultScreen.tsx`), mesmo sentido. */
export const OUTCOME_COPY: Record<ValidationOutcome, OutcomeCopy> = {
  SUCCESS: {
    title: 'Brinde validado!',
    subtitle: 'Check-in realizado com sucesso.',
    tone: 'success',
    icon: 'check',
    hidesVoucher: false,
  },
  ALREADY_CONSUMED: {
    title: 'Já utilizado',
    subtitle: 'Este voucher já foi resgatado anteriormente.',
    tone: 'warning',
    icon: 'alert',
    hidesVoucher: false,
  },
  EXPIRED: {
    title: 'Brinde expirado',
    subtitle: 'Este voucher ultrapassou a data de validade.',
    tone: 'danger',
    icon: 'clock',
    hidesVoucher: false,
  },
  WRONG_ESTABLISHMENT: {
    title: 'Local inválido',
    subtitle: 'Este brinde não pode ser utilizado neste estabelecimento.',
    tone: 'danger',
    icon: 'map-pin-off',
    hidesVoucher: true,
    guidance:
      'Este voucher foi emitido para uma unidade ou parceiro diferente. Por favor, oriente o cliente a verificar o local de resgate impresso no voucher.',
  },
  UNKNOWN_CODE: {
    title: 'Código inválido',
    subtitle: 'Não encontramos esse código na base da GAV Resorts.',
    tone: 'danger',
    icon: 'x',
    hidesVoucher: true,
    guidance:
      'Não foi possível recuperar as informações deste brinde. Verifique o código e tente novamente.',
  },
  BLOCKED: {
    title: 'Voucher bloqueado',
    subtitle: 'Este voucher foi bloqueado e não pode ser utilizado.',
    tone: 'danger',
    icon: 'ban',
    hidesVoucher: false,
  },
}

/** `BLOCKED` com o voucher `CANCELLED` (PP-148): desempata pelo status. */
export const CANCELLED_COPY: OutcomeCopy = {
  title: 'Voucher cancelado',
  subtitle: 'Este voucher foi cancelado e não pode ser utilizado.',
  tone: 'danger',
  icon: 'ban',
  hidesVoucher: false,
}

/**
 * Consulta sem baixa (PP-672): `SUCCESS` só diz que o brinde está disponível.
 * Nunca "Brinde validado" — nada foi consumido.
 */
export const LOOKUP_SUCCESS_COPY: OutcomeCopy = {
  title: 'Disponível para entrega',
  subtitle: 'Este voucher está válido. A consulta não dá baixa.',
  tone: 'success',
  icon: 'check',
  hidesVoucher: false,
}

const NOT_ISSUED_BY_PLATFORM = 'Este QR não foi emitido pela plataforma'

/** Texto adicional por `rejection_reason` (PP-523). Razão fora daqui cai no texto do outcome. */
export const REJECTION_REASON_TEXT: Record<string, string> = {
  SIGNATURE_INVALID: NOT_ISSUED_BY_PLATFORM,
  UNKNOWN_KID: NOT_ISSUED_BY_PLATFORM,
  MALFORMED: NOT_ISSUED_BY_PLATFORM,
  NOT_FOUND: 'Não encontramos esse código',
}

export interface ResolveOutcomeInput {
  outcome: ValidationOutcome
  rejection_reason?: string
  voucherStatus?: string
  /** Consulta sem baixa: `SUCCESS` vira "Disponível para entrega". */
  lookup?: boolean
}

export function resolveOutcomeCopy({
  outcome,
  rejection_reason,
  voucherStatus,
  lookup,
}: ResolveOutcomeInput): OutcomeCopy {
  if (lookup && outcome === 'SUCCESS') return LOOKUP_SUCCESS_COPY
  if (outcome === 'BLOCKED' && voucherStatus === 'CANCELLED') return CANCELLED_COPY
  const base = OUTCOME_COPY[outcome] ?? OUTCOME_COPY.UNKNOWN_CODE
  const extra =
    outcome !== 'SUCCESS' && rejection_reason && Object.hasOwn(REJECTION_REASON_TEXT, rejection_reason)
      ? REJECTION_REASON_TEXT[rejection_reason]
      : undefined
  return extra ? { ...base, subtitle: extra } : base
}
