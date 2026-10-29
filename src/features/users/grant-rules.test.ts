import { describe, expect, it } from 'vitest'
import {
  SUPERADMIN_RESERVED_FLAGS,
  isPasswordFlagBeyondCaller,
  isReservedForSuperadmin,
} from './grant-rules'

describe('grant-rules', () => {
  it('fixa as cinco permissões reservadas à Pagana (espelho da API)', () => {
    expect([...SUPERADMIN_RESERVED_FLAGS].sort()).toEqual(
      [
        'canApproveGrantRequests',
        'canConfigureCompanySync',
        'canManageCompanyMembers',
        'canManageGlobalSyncConfig',
        'canReplayTseRecords',
      ].sort(),
    )
    expect(isReservedForSuperadmin('canManageUsers')).toBe(false)
  })

  it('PP-465: flag de senha só vai se o chamador a tem', () => {
    expect(isPasswordFlagBeyondCaller('canSetUserPasswords', ['canManageUsers'])).toBe(true)
    expect(isPasswordFlagBeyondCaller('canSetUserPasswords', ['canSetUserPasswords'])).toBe(false)
    expect(isPasswordFlagBeyondCaller('canViewAudit', [])).toBe(false)
  })
})
