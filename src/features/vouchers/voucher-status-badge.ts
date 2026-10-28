import type { BadgeTone } from '../../components/list/StatusBadge'

/**
 * Rótulo pt-BR + tom do selo de cada `VoucherStatus` — fonte única para
 * Vouchers e para o bloco Operacional do Início (PP-98).
 */
export const VOUCHER_STATUS_BADGE: Record<string, { tone: BadgeTone; label: string }> = {
  ISSUED: { tone: 'green', label: 'Disponível' },
  AVAILABLE: { tone: 'green', label: 'Disponível' },
  VALIDATED: { tone: 'amber', label: 'Consumido' },
  CONSUMED: { tone: 'amber', label: 'Consumido' },
  EXPIRED: { tone: 'red', label: 'Expirado' },
  CANCELLED: { tone: 'red', label: 'Cancelado' },
  BLOCKED: { tone: 'red', label: 'Bloqueado' },
}
