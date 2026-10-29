import { describe, expect, it } from 'vitest'
import { SUPERADMIN_RESERVED_FLAGS, isReservedForSuperadmin } from './grant-rules'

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
})
