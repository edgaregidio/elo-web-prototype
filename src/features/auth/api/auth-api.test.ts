import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  changePasswordApi,
  changePasswordWithRestrictedTokenApi,
  confirmPasswordResetApi,
  loginApi,
  requestPasswordResetApi,
} from './auth-api'
import { ApiError } from '../../../lib/api/api-error'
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

  it('requestPasswordResetApi é público, manda o login cru (a API apara e resolve a caixa) e erra só na tela', () => {
    void requestPasswordResetApi('  Op@X.com ')
    expect(apiRequest).toHaveBeenCalledWith('/auth/password-reset/request', {
      method: 'POST',
      body: { login: '  Op@X.com ' },
      skipAuth: true,
      skipHealthNotification: true,
    })
  })

  it('confirmPasswordResetApi é público', () => {
    const body = { token: 'a-b_c', newPassword: 'nova-senha-1', confirmPassword: 'nova-senha-1' }
    void confirmPasswordResetApi(body)
    expect(apiRequest).toHaveBeenCalledWith('/auth/password-reset/confirm', {
      method: 'POST',
      body,
      skipAuth: true,
      skipHealthNotification: true,
    })
  })

  it('loginApi manda o login cru, numa tentativa só', async () => {
    vi.mocked(apiRequest).mockRejectedValueOnce(new ApiError({ message: 'x', status: 401 }))
    await expect(loginApi({ login: ' Op@X.com ', password: 'p' })).rejects.toBeInstanceOf(ApiError)
    expect(apiRequest).toHaveBeenCalledTimes(1)
    expect(apiRequest).toHaveBeenCalledWith('/auth/login', {
      method: 'POST',
      body: { login: ' Op@X.com ', password: 'p' },
      skipHealthNotification: false,
      skipAuth: true,
    })
  })
})
