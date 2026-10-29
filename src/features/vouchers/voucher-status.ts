import type { BadgeTone } from '../../components/list/StatusBadge'
import type { VoucherStatus } from './types/voucher.types'

/** Um mapa só para a lista e o detalhe (PP-219): antes CANCELLED e BLOCKED liam "Bloqueado" e VALIDATED lia "Consumido". */
export const VOUCHER_STATUS_BADGE: Record<VoucherStatus, { tone: BadgeTone; label: string }> = {
  ISSUED: { tone: 'green', label: 'Disponível' },
  AVAILABLE: { tone: 'green', label: 'Disponível' },
  VALIDATED: { tone: 'amber', label: 'Reservado' },
  CONSUMED: { tone: 'amber', label: 'Consumido' },
  EXPIRED: { tone: 'red', label: 'Expirado' },
  CANCELLED: { tone: 'red', label: 'Cancelado' },
  BLOCKED: { tone: 'slate', label: 'Bloqueado' },
}

export function isConsumedStatus(status: VoucherStatus): boolean {
  return status === 'CONSUMED'
}

/**
 * Só emitido/disponível tem ticket: PDF e envio por e-mail. A API recusa os
 * outros com `VOUCHER_NOT_RENDERABLE`.
 */
export function isRenderableStatus(status: VoucherStatus): boolean {
  return status === 'ISSUED' || status === 'AVAILABLE'
}

/**
 * Só emitido/disponível pode ser trocado (`replaceVoucherId`) ou cancelado
 * (`POST /vouchers/{id}/cancel`): VALIDATED é reserva em andamento no balcão
 * (409 `VOUCHER_IN_USE`) e os demais não estão ativos (409 `VOUCHER_NOT_ACTIVE`).
 * Hoje coincide com `isRenderableStatus`, mas é outra regra — por isso tem nome.
 */
export function isActionableStatus(status: VoucherStatus): boolean {
  return status === 'ISSUED' || status === 'AVAILABLE'
}

/**
 * A frase de VALIDATED antes de agir: o aviso de troca e o botão Cancelar do
 * detalhe. As respostas 409 `VOUCHER_IN_USE` de emitir e cancelar têm texto
 * próprio do contexto (`issue-voucher-error.ts`, `cancel-voucher-error.ts`).
 */
export const VOUCHER_IN_USE_MESSAGE =
  'Reservado no balcão: não pode ser trocado nem cancelado agora.'

export const VOUCHER_ORIGIN_LABELS = {
  INTERNAL: 'Plataforma',
  MANUAL_EXCEPTION: 'Exceção manual',
  CORPORATE: 'Corporativo',
  TSE_SYNC: 'TSE',
} as const

/** PP-131/PP-144: o motivo de `voucher.cancellation.reason`. */
export const VOUCHER_CANCEL_REASON_LABELS = {
  ELO_CANCELLED: 'Cancelado pela central',
  ELO_REPLACED: 'Substituído pela central',
  TSE_REVERSED: 'Estornado no TSE',
  TSE_INVALIDATED: 'Invalidado no TSE',
  TSE_DELETED: 'Excluído no TSE',
} as const
