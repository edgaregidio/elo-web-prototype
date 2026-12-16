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

  it('Financeiro (sem canManageMasterData: sem Parceiros, PP-101)', () => {
    expect(labels(visibleNav(canFrom(['canReviewStatements', 'canViewMonthlyHistory'])))).toEqual([
      'Início',
      'Relatórios',
      'Financeiro',
    ])
  })

  it('Operacional', () => {
    expect(
      labels(
        visibleNav(canFrom(['canReadQrCodeAndCode', 'canIssueVouchers', 'canValidateVouchers'])),
      ),
    ).toEqual(['Início', 'Vouchers', 'Consultar'])
  })

  // `canViewPartnerStatementPage` é flag de parceiro: a API de estabelecimentos
  // (de onde a tela de Parceiros lê) não a aceita, então sozinha ela não abre
  // o menu — abrir levaria a um 403.
  it('parceiro (sem canManageMasterData: sem Parceiros no menu, PP-101)', () => {
    expect(
      labels(visibleNav(canFrom(['canValidateVouchers', 'canViewPartnerStatementPage']))),
    ).toEqual(['Início', 'Consultar'])
  })

  it('item Parceiros só aparece com canManageMasterData (PP-101)', () => {
    const semPermissao = visibleNav(canFrom(['canReviewStatements'])).find(
      (e) => e.label === 'Parceiros',
    )
    expect(semPermissao).toBeUndefined()

    const comPermissao = visibleNav(canFrom(['canManageMasterData'])).find(
      (e) => e.label === 'Parceiros',
    )
    expect(comPermissao?.kind).toBe('leaf')
    expect(comPermissao?.kind === 'leaf' && comPermissao.to).toBe('/parceiros')
  })

  it('sem permissão nenhuma só Início', () => {
    expect(labels(visibleNav(() => false))).toEqual(['Início'])
  })
})
