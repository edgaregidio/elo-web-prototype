import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { changePasswordApi, changePasswordWithRestrictedTokenApi } from './auth-api'
import { isPasswordChangeRequired } from '../types/auth.types'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('auth-api (PP-45)', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('changePasswordApi (troca voluntária) é autenticada e sem refresh automático (roda sob a trava de credencial)', () => {
    const body = { currentPassword: 'a', newPassword: 'b', confirmPassword: 'b' }
    void changePasswordApi(body)
    expect(apiRequest).toHaveBeenCalledWith('/auth/change-password', {
      method: 'POST',
      body,
      refreshOn401: false,
    })
  })

  it('changePasswordWithRestrictedTokenApi manda o token restrito explícito e pula o ciclo de refresh', () => {
    const body = { currentPassword: 'a', newPassword: 'b', confirmPassword: 'b' }
    void changePasswordWithRestrictedTokenApi(body, 'token-x')
    expect(apiRequest).toHaveBeenCalledWith('/auth/change-password', {
      method: 'POST',
      body,
      skipAuth: true,
      headers: { Authorization: 'Bearer token-x' },
    })
  })

  it('isPasswordChangeRequired distingue a resposta restrita do par de tokens', () => {
    expect(
      isPasswordChangeRequired({
        mustChangePassword: true,
        reason: 'ADMIN_RESET',
        passwordChangeToken: 't',
      }),
    ).toBe(true)
    expect(isPasswordChangeRequired({ accessToken: 'a', refreshToken: 'r' })).toBe(false)
  })
})
