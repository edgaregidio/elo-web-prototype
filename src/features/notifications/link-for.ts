import { PERIOD_PARAM } from '../context/context-params'
import type { NotificationItem } from './types/notification.types'

const STATEMENT_TYPES = new Set([
  'STATEMENT_PENDING_ATTACHMENT',
  'STATEMENT_SUBMITTED',
  'STATEMENT_APPROVED',
  'STATEMENT_REJECTED',
  'STATEMENT_PAID',
  'STATEMENT_ATTACHMENT_REMOVED',
  'PAYABLE_PAID',
])

function stringOf(data: Record<string, unknown>, key: string): string | null {
  const value = data[key]
  return typeof value === 'string' && value ? value : null
}

/**
 * Para onde o clique numa notificação leva (spec PP-24, §3). `null` para um
 * tipo que este web não conhece — ou um voucher sem id: o clique só marca
 * lida e não navega.
 *
 * `canReviewStatements`: o fechamento mensal (`/financeiro/fechamento`) é
 * gated por essa flag. Quem não a tem nunca é levado até lá — o clique só
 * marca lida, e a tela não mostra "Abrir" para um destino que ela negaria.
 * O padrão é `true` para quem chama sem saber (testes, usos antigos).
 *
 * Suposições documentadas na PR: o extrato cai em
 * `/parceiros/:establishmentId/financeiro` até PP-104, e uma exceção vai ao
 * fechamento até PP-108.
 */
export function linkFor(
  item: NotificationItem,
  { canReviewStatements = true }: { canReviewStatements?: boolean } = {},
): string | null {
  const data = item.data ?? {}
  const closing = canReviewStatements ? '/financeiro/fechamento' : null

  if (STATEMENT_TYPES.has(item.type)) {
    const establishmentId = stringOf(data, 'establishmentId')
    if (!establishmentId) return closing
    const period = stringOf(data, 'period')
    const base = `/parceiros/${encodeURIComponent(establishmentId)}/financeiro`
    if (!period) return base
    const search = new URLSearchParams({ [PERIOD_PARAM]: period })
    return `${base}?${search.toString()}`
  }

  switch (item.type) {
    case 'EXCEPTION_ADJUDICATED':
      return closing
    case 'VOUCHER_CANCELLED': {
      const voucherId =
        stringOf(data, 'voucherId') ??
        (item.relatedEntityType === 'VOUCHER' ? item.relatedEntityId : null)
      return voucherId ? `/vouchers/${encodeURIComponent(voucherId)}` : null
    }
    case 'PASSWORD_RESET_BY_ADMIN':
      return '/conta'
    default:
      return null
  }
}
