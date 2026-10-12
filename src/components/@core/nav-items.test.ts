import { describe, expect, it } from 'vitest'
import type { PermissionRequirement } from '../../features/auth/permissions/permission-requirement'
import { type NavEntry, visibleNav } from './nav-items'

const canFrom =
  (flags: string[]) =>
  (r: PermissionRequirement): boolean =>
    typeof r === 'string'
      ? flags.includes(r)
      : 'any' in r
        ? r.any.some((f) => flags.includes(f))
        : 'all' in r
          ? r.all.every((f) => flags.includes(f))
          : false

const labels = (entries: NavEntry[]) => entries.map((e) => e.label)

describe('visibleNav', () => {
  it('Administrativo', () => {
    expect(
      labels(
        visibleNav(
          canFrom([
            'canManageUsers',
            'canManageMasterData',
            'canViewMonthlyHistory',
            'canReadQrCodeAndCode',
            'canIssueVouchers',
          ]),
        ),
      ),
    ).toEqual(['Início', 'Vouchers', 'Brindes', 'Parceiros', 'Relatórios', 'Administração'])
  })

  it('Financeiro', () => {
    expect(labels(visibleNav(canFrom(['canReviewStatements', 'canViewMonthlyHistory'])))).toEqual([
      'Início',
      'Parceiros',
      'Relatórios',
      'Financeiro',
    ])
  })

  it('Operacional', () => {
    expect(
      labels(
        visibleNav(canFrom(['canReadQrCodeAndCode', 'canIssueVouchers', 'canValidateVouchers'])),
      ),
    ).toEqual(['Início', 'Vouchers'])
  })

  // `canViewPartnerStatementPage` é flag de parceiro: a API de estabelecimentos
  // (de onde a tela de Parceiros lê) não a aceita, então sozinha ela não abre
  // o menu — abrir levaria a um 403.
  it('parceiro sem canManageMasterData/canReviewStatements não vê Parceiros', () => {
    expect(
      labels(visibleNav(canFrom(['canValidateVouchers', 'canViewPartnerStatementPage']))),
    ).toEqual(['Início', 'Vouchers'])
  })

  it('grupo mantém só filhos permitidos', () => {
    const parceiros = visibleNav(canFrom(['canReviewStatements'])).find(
      (e) => e.label === 'Parceiros',
    )
    expect(parceiros?.kind === 'group' && parceiros.children.map((c) => c.label)).toEqual([
      'Parceiros',
    ])
  })

  it('sem permissão nenhuma só Início', () => {
    expect(labels(visibleNav(() => false))).toEqual(['Início'])
  })
})
