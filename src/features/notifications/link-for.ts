import type { NotificationItem } from './types/notification.types'
import { PARTNERS_READ } from '../../components/@core/nav-items'
import { partnerBasePath } from '../partners/partner-paths'
import type { PermissionRequirement } from '../auth/permissions/permission-requirement'
import { requirementForPath } from '../auth/permissions/route-permissions'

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

/** Responde se a pessoa abre uma rota com este requisito (`usePermission().can`). */
export type CanReach = (requirement: PermissionRequirement) => boolean

/**
 * Os mesmos requisitos que o router põe nos destinos (`routes.tsx`): o
 * detalhe do parceiro (`PARTNERS_READ`), o fechamento mensal e o detalhe do
 * voucher (`ROUTE_PERMISSIONS`). Copiar uma flag à mão aqui deixou passar o
 * parceiro (`canViewPartnerStatementPage` não abre `/parceiros/:id`) e quem só
 * emite voucher (`/vouchers/:id` exige `canReadQrCodeAndCode`).
 */
const PARTNER_PAGE: PermissionRequirement = PARTNERS_READ
// Sem a entrada na tabela (rota renomeada), ninguém alcança: `any: []` é
// sempre falso, então o link some em vez de levar a um redirect.
const NOBODY: PermissionRequirement = { any: [] }
const CLOSING: PermissionRequirement = requirementForPath('/financeiro/fechamento') ?? NOBODY
const VOUCHERS: PermissionRequirement = requirementForPath('/vouchers') ?? NOBODY
const EXCEPTIONS: PermissionRequirement = requirementForPath('/excecoes') ?? NOBODY

/**
 * Para onde o clique numa notificação leva (spec PP-24, §3). `null` quando
 * não há destino que a pessoa abra — um tipo que este web não conhece, um
 * voucher sem id, ou uma rota cujo requisito ela não tem: o clique só marca
 * lida e a tela não mostra "Abrir" para um destino que o router negaria.
 *
 * `canReach` decide pelo requisito da rota (o chamador passa `can`, e
 * `false` sem vínculo ativo: tudo, menos `/conta`, fica atrás do
 * `RequireMembership`). O padrão libera tudo, para quem chama sem saber
 * (testes, usos antigos).
 *
 * Suposições documentadas na PR: o extrato cai em
 * `/parceiros/:establishmentId/financeiro?ano=` (ou a página do extrato, para
 * quem revisa) até PP-104; a exceção julgada abre `/excecoes/:id` (PP-108).
 */
export function linkFor(
  item: NotificationItem,
  { canReach = () => true }: { canReach?: CanReach } = {},
): string | null {
  const data = item.data ?? {}
  const closing = canReach(CLOSING) ? '/financeiro/fechamento' : null

  if (STATEMENT_TYPES.has(item.type)) {
    const establishmentId = stringOf(data, 'establishmentId')
    const period = stringOf(data, 'period')
    const validPeriod = period && /^\d{4}-\d{2}$/.test(period) ? period : null
    // A página do extrato (PP-428), quando há estabelecimento e período: o
    // mesmo gate do fechamento (`canReviewStatements`).
    if (establishmentId && validPeriod && canReach(CLOSING)) {
      return `/financeiro/extratos/${encodeURIComponent(establishmentId)}/${validPeriod}`
    }
    if (!establishmentId || !canReach(PARTNER_PAGE)) return closing
    const base = `${partnerBasePath(establishmentId)}/financeiro`
    // O filtro que a aba Financeiro entende é `ano` (como faz a Visão geral do
    // parceiro). `?periodo=` ela ignora — e ele é o parâmetro do CONTEXTO de
    // trabalho: o clique trocaria em silêncio o período da ContextBar.
    const year = validPeriod?.slice(0, 4)
    if (!year) return base
    return `${base}?${new URLSearchParams({ ano: year }).toString()}`
  }

  switch (item.type) {
    case 'EXCEPTION_ADJUDICATED': {
      // A página da própria exceção (PP-108), para quem a rota deixa; senão
      // o fechamento, como antes.
      const exceptionId =
        stringOf(data, 'exceptionId') ??
        (item.relatedEntityType === 'EXCEPTION' ? item.relatedEntityId : null)
      if (exceptionId && canReach(EXCEPTIONS)) {
        return `/excecoes/${encodeURIComponent(exceptionId)}`
      }
      return closing
    }
    case 'VOUCHER_CANCELLED': {
      const voucherId =
        stringOf(data, 'voucherId') ??
        (item.relatedEntityType === 'VOUCHER' ? item.relatedEntityId : null)
      return voucherId && canReach(VOUCHERS) ? `/vouchers/${encodeURIComponent(voucherId)}` : null
    }
    case 'PASSWORD_RESET_BY_ADMIN':
      // A troca de senha mora em Meu painel › Segurança desde a PP-258
      // (`/conta` virou um redirect para lá).
      return '/meu-painel/seguranca'
    default:
      return null
  }
}
