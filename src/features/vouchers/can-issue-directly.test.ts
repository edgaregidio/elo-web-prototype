import { describe, expect, it } from 'vitest'
import type { User } from '../auth/types/auth.types'
import { canIssueDirectly } from './can-issue-directly'

function user(overrides: Partial<User>): User {
  return {
    id: 'u1',
    tenant: 'gav',
    establishmentId: null,
    permissions: [],
    pagana: false,
    ...overrides,
  }
}

describe('canIssueDirectly', () => {
  it('Pagana emite quando a permissão de canal web foi concedida', () => {
    expect(canIssueDirectly(user({ pagana: true }), true)).toBe(true)
  })

  it('conta central com canIssueVouchers emite', () => {
    expect(canIssueDirectly(user({ permissions: ['canIssueVouchers'] }), true)).toBe(true)
  })

  it('conta central sem a permissão não emite', () => {
    expect(canIssueDirectly(user({ permissions: ['canManageMasterData'] }), false)).toBe(false)
  })

  it('conta de parceiro não emite pela web, mesmo com canIssueVouchers (D11)', () => {
    expect(
      canIssueDirectly(user({ permissions: ['canIssueVouchers'], establishmentId: 'est-1' }), true),
    ).toBe(false)
  })

  it('sem sessão não emite', () => {
    expect(canIssueDirectly(null, true)).toBe(false)
    expect(canIssueDirectly(undefined, true)).toBe(false)
  })
})
