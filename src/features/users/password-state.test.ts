import { describe, expect, it } from 'vitest'
import { PASSWORD_STATUS_FILTER_LABEL, passwordState } from './password-state'
import type { User } from './types/user.types'

const RECEIVED = new Date('2026-10-08T12:00:00.000Z').getTime()
const HOUR = 60 * 60 * 1000
const HOUR_S = 60 * 60

const aUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'u-1',
    login: 'user@example.com',
    mustChangePassword: false,
    temporaryPasswordExpiresAt: null,
    temporaryPasswordExpiresInSeconds: null,
    ...overrides,
  }) as User

/**
 * `temporaryPasswordExpiresAt` é só exibição; o estado sai dos segundos. Os
 * testes a preenchem de propósito com uma data que NÃO bate com os segundos,
 * para provar que a data (e o relógio do servidor) não entra na conta.
 */
const withTemporary = (expiresInSeconds: number) =>
  aUser({
    mustChangePassword: true,
    temporaryPasswordExpiresAt: '2000-01-01T00:00:00.000Z',
    temporaryPasswordExpiresInSeconds: expiresInSeconds,
  })

describe('passwordState', () => {
  it('null quando não precisa trocar a senha, mesmo com validade preenchida', () => {
    expect(
      passwordState(
        aUser({
          mustChangePassword: false,
          temporaryPasswordExpiresAt: new Date(RECEIVED + HOUR).toISOString(),
          temporaryPasswordExpiresInSeconds: HOUR_S,
        }),
        RECEIVED,
        RECEIVED,
      ),
    ).toBeNull()
  })

  it('temporary enquanto os segundos recebidos ainda não passaram, contados de quando a resposta chegou', () => {
    expect(passwordState(withTemporary(HOUR_S), RECEIVED + HOUR - 1, RECEIVED)).toBe('temporary')
  })

  it('expired quando os segundos recebidos já passaram — não "required", que é só quem nunca teve temporária', () => {
    expect(passwordState(withTemporary(HOUR_S), RECEIVED + HOUR + 1, RECEIVED)).toBe('expired')
  })

  it('expired quando a API já mandou 0 (venceu antes da resposta)', () => {
    expect(passwordState(withTemporary(0), RECEIVED, RECEIVED)).toBe('expired')
  })

  it('o limite exato (prazo == agora) já conta como vencida', () => {
    expect(passwordState(withTemporary(HOUR_S), RECEIVED + HOUR, RECEIVED)).toBe('expired')
  })

  it('required quando nunca teve senha temporária', () => {
    expect(passwordState(aUser({ mustChangePassword: true }), RECEIVED, RECEIVED)).toBe('required')
  })

  it('required mesmo com nowMs desconhecido (null), quando não há validade a comparar', () => {
    expect(passwordState(aUser({ mustChangePassword: true }), null, RECEIVED)).toBe('required')
  })

  it('null com nowMs desconhecido (null) quando a resposta depende do relógio', () => {
    expect(passwordState(withTemporary(HOUR_S), null, RECEIVED)).toBeNull()
  })

  it('null (sem badge) quando há validade mas os segundos não vieram, em vez de fingir saber', () => {
    expect(
      passwordState(
        aUser({
          mustChangePassword: true,
          temporaryPasswordExpiresAt: new Date(RECEIVED + HOUR).toISOString(),
          temporaryPasswordExpiresInSeconds: null,
        }),
        RECEIVED,
        RECEIVED,
      ),
    ).toBeNull()
  })

  it('o filtro só oferece os valores que a API aceita em ?passwordStatus=', () => {
    expect(Object.keys(PASSWORD_STATUS_FILTER_LABEL).sort()).toEqual(['required', 'temporary'])
  })
})
