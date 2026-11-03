import type { RoutePermission } from '../auth/permissions/route-permissions'

/**
 * Rota da área do parceiro (PP-535): o mesmo formato de `RoutePermission`
 * (caminho + requisito + rótulo de menu), sem `landingPriority` — o destino
 * pós-login da conta de estabelecimento é sempre `/parceiro` (PP-526).
 * Fonte única do menu (`PartnerNav`) e da guarda de cada rota.
 */
export interface PartnerRoute extends Pick<RoutePermission, 'path' | 'requirement'> {
  menu: { label: string }
  /** Texto do `RestrictedCard` desta tela, quando abre sem a flag. */
  restrictedDescription: string
}

export const PARTNER_ROUTES: readonly PartnerRoute[] = [
  {
    path: '/parceiro/validar',
    requirement: { all: ['canValidateVouchers', 'canReadQrCodeAndCode'] },
    menu: { label: 'Validar voucher' },
    restrictedDescription: 'A validação de vouchers não está liberada para a sua conta.',
  },
  {
    path: '/parceiro/validar/lote',
    requirement: { all: ['canValidateVouchers', 'canReadQrCodeAndCode'] },
    menu: { label: 'Validar em lote' },
    restrictedDescription: 'A validação em lote não está liberada para a sua conta.',
  },
  {
    path: '/parceiro/consultar',
    requirement: 'canReadQrCodeAndCode',
    menu: { label: 'Consultar voucher' },
    restrictedDescription: 'A consulta de vouchers não está liberada para a sua conta.',
  },
  {
    path: '/parceiro/hoje',
    requirement: 'canReadQrCodeAndCode',
    menu: { label: 'Validados hoje' },
    restrictedDescription: 'A lista de vouchers de hoje não está liberada para a sua conta.',
  },
  {
    path: '/parceiro/extratos',
    requirement: 'canViewPartnerStatementPage',
    menu: { label: 'Extratos' },
    restrictedDescription: 'Os extratos do estabelecimento não estão liberados para a sua conta.',
  },
  {
    path: '/parceiro/equipe',
    requirement: 'canManageUsers',
    menu: { label: 'Equipe' },
    restrictedDescription: 'A gestão da equipe não está liberada para a sua conta.',
  },
]
