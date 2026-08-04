import { describe, expect, it } from 'vitest'
import { getUserFromToken, isTokenExpired, parseJwt, validateAuthTokens } from './token-storage'

// Token fictício para testes
const MOCK_VALID_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIzZjFiNmEyZS02ZDFhLTRmN2MtOWE1Mi04YzJmMGYxZDRlMDEiLCJ0ZW5hbnQiOiJnYXYiLCJlc3RhYmxpc2htZW50SWQiOm51bGwsInBlcm1pc3Npb25zIjpbImNhblJlYWRRckNvZGVBbmRDb2RlIiwiY2FuTWFuYWdlVXNlcnMiXSwidG9rZW5WZXJzaW9uIjowLCJpYXQiOjE3ODU0NDM2OTEsImV4cCI6OTk5OTk5OTk5OX0.dummy_signature'

const MOCK_EXPIRED_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIzZjFiNmEyZS02ZDFhLTRmN2MtOWE1Mi04YzJmMGYxZDRlMDEiLCJ0ZW5hbnQiOiJnYXYiLCJlc3RhYmxpc2htZW50SWQiOm51bGwsInBlcm1pc3Npb25zIjpbXSwidG9rZW5WZXJzaW9uIjowLCJpYXQiOjEwMDAwMDAwMDAsImV4cCI6MTAwMDAwMDAxMH0.dummy_signature'

describe('token-storage (JWT Parsing)', () => {
  it('deve decodificar o payload do JWT corretamente', () => {
    const payload = parseJwt(MOCK_VALID_JWT)
    expect(payload).not.toBeNull()
    expect(payload?.sub).toBe('3f1b6a2e-6d1a-4f7c-9a52-8c2f0f1d4e01')
    expect(payload?.tenant).toBe('gav')
    expect(payload?.permissions).toContain('canReadQrCodeAndCode')
  })

  it('deve mapear o usuário a partir do token', () => {
    const user = getUserFromToken(MOCK_VALID_JWT)
    expect(user).not.toBeNull()
    expect(user?.id).toBe('3f1b6a2e-6d1a-4f7c-9a52-8c2f0f1d4e01')
    expect(user?.tenant).toBe('gav')
    expect(user?.permissions).toHaveLength(2)
  })

  it('deve identificar tokens expirados e tokens válidos', () => {
    expect(isTokenExpired(MOCK_VALID_JWT)).toBe(false)
    expect(isTokenExpired(MOCK_EXPIRED_JWT)).toBe(true)
  })

  it('deve rejeitar pares de tokens inválidos ou expirados', () => {
    expect(validateAuthTokens({ accessToken: 'invalid', refreshToken: 'refresh' })).toBeNull()
    expect(
      validateAuthTokens({ accessToken: MOCK_EXPIRED_JWT, refreshToken: 'refresh' }),
    ).toBeNull()
    expect(validateAuthTokens({ accessToken: MOCK_VALID_JWT, refreshToken: '' })).toBeNull()
    expect(
      validateAuthTokens({ accessToken: MOCK_VALID_JWT, refreshToken: 'refresh' }),
    ).not.toBeNull()
  })
})
