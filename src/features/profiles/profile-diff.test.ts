import { describe, expect, it } from 'vitest'
import { diffProfilePermissions } from './profile-diff'

describe('diffProfilePermissions', () => {
  it('separa o que entra do que sai', () => {
    expect(
      diffProfilePermissions(
        ['canManageUsers', 'canViewAudit'],
        ['canViewAudit', 'canIssueVouchers'],
      ),
    ).toEqual({ added: ['canIssueVouchers'], removed: ['canManageUsers'] })
  })

  it('perfis iguais, em qualquer ordem, não têm diferença', () => {
    expect(
      diffProfilePermissions(
        ['canManageUsers', 'canViewAudit'],
        ['canViewAudit', 'canManageUsers'],
      ),
    ).toEqual({ added: [], removed: [] })
  })

  it('vazios não têm diferença; de vazio, tudo entra; para vazio, tudo sai', () => {
    expect(diffProfilePermissions([], [])).toEqual({ added: [], removed: [] })
    expect(diffProfilePermissions([], ['canViewAudit'])).toEqual({
      added: ['canViewAudit'],
      removed: [],
    })
    expect(diffProfilePermissions(['canViewAudit'], [])).toEqual({
      added: [],
      removed: ['canViewAudit'],
    })
  })

  it('mantém a ordem de origem e não repete', () => {
    expect(
      diffProfilePermissions(
        ['canViewAudit', 'canViewAudit', 'canManageUsers'],
        ['canIssueVouchers', 'canIssueVouchers', 'canValidateVouchers'],
      ),
    ).toEqual({
      added: ['canIssueVouchers', 'canValidateVouchers'],
      removed: ['canViewAudit', 'canManageUsers'],
    })
  })
})
