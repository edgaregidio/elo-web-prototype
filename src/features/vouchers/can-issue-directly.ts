import type { User } from '../auth/types/auth.types'

/**
 * Quem emite voucher DIRETAMENTE pela web: uma conta CENTRAL (inclusive a Pagana) com
 * `canIssueVouchers`. Uma conta de parceiro também carrega `canIssueVouchers`
 * (D11), mas o fluxo dela é outro — quem tem estabelecimento não vê o botão.
 *
 * É a regra do botão "Novo Voucher" (Vouchers) e do "Emitir Voucher (QR Code)"
 * da linha (Beneficiários): uma só, para as duas portas da mesma rota.
 */
export function canIssueDirectly(
  user: User | null | undefined,
  canIssueVouchers: boolean,
): boolean {
  return Boolean(user && canIssueVouchers && !user.establishmentId)
}
