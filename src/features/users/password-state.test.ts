import { describe, expect, it } from 'vitest'
import { passwordState } from './password-state'
import type { User } from './types/user.types'

const NOW = new Date('2026-10-08T12:00:00.000Z').getTime()
const HOUR = 60 * 60 * 1000

const aUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'u-1',
    login: 'user@example.com',
    mustChangePassword: false,
    temporaryPasswordExpiresAt: null,
    ...overrides,
  }) as User

describe('passwordState', () => {
  it('null quando não precisa trocar a senha, mesmo com validade preenchida', () => {
    expect(
      passwordState(
        aUser({
          mustChangePassword: false,
          temporaryPasswordExpiresAt: new Date(NOW + HOUR).toISOString(),
        }),
        NOW,
      ),
    ).toBeNull()
  })

  it('temporary quando a senha temporária ainda não venceu', () => {
    expect(
      passwordState(
        aUser({
          mustChangePassword: true,
          temporaryPasswordExpiresAt: new Date(NOW + HOUR).toISOString(),
        }),
        NOW,
      ),
    ).toBe('temporary')
  })

  it('required quando a senha temporária já venceu', () => {
    expect(
      passwordState(
        aUser({
          mustChangePassword: true,
          temporaryPasswordExpiresAt: new Date(NOW - HOUR).toISOString(),
        }),
        NOW,
      ),
    ).toBe('required')
  })

  it('required quando nunca teve senha temporária', () => {
    expect(
      passwordState(aUser({ mustChangePassword: true, temporaryPasswordExpiresAt: null }), NOW),
    ).toBe('required')
  })

  it('required para uma data ilegível, em vez de travar em "temporary"', () => {
    expect(
      passwordState(
        aUser({ mustChangePassword: true, temporaryPasswordExpiresAt: 'not-a-date' }),
        NOW,
      ),
    ).toBe('required')
  })

  it('o limite exato (validade == agora) já conta como vencida', () => {
    expect(
      passwordState(
        aUser({
          mustChangePassword: true,
          temporaryPasswordExpiresAt: new Date(NOW).toISOString(),
        }),
        NOW,
      ),
    ).toBe('required')
  })
})
