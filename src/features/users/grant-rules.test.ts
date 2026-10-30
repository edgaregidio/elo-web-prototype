import { describe, expect, it } from 'vitest'
import {
  ACCOUNT_ONLY_FLAGS,
  SUPERADMIN_RESERVED_FLAGS,
  isAccountOnly,
  isReservedForSuperadmin,
} from './grant-rules'

describe('grant-rules', () => {
  it('fixa as seis permissões reservadas à Pagana (espelho da API)', () => {
    expect([...SUPERADMIN_RESERVED_FLAGS].sort()).toEqual(
      [
        'canApproveGrantRequests',
        'canConfigureCompanySync',
        'canManageCompanyMembers',
        'canManageGlobalSyncConfig',
        'canReplayTseRecords',
        // PP-759: a central que lê o extrato do tenant inteiro.
        'canViewTenantWideStatements',
      ].sort(),
    )
    expect(isReservedForSuperadmin('canManageUsers')).toBe(false)
  })

  it('fixa as permissões só de conta, que nenhum perfil leva (espelho de TENANT_WIDE_STATEMENT_FLAGS)', () => {
    expect([...ACCOUNT_ONLY_FLAGS]).toEqual(['canViewTenantWideStatements'])
    expect(isAccountOnly('canViewTenantWideStatements')).toBe(true)
    expect(isAccountOnly('canManageUsers')).toBe(false)
  })
})
