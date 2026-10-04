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

  it('changePasswordApi (troca voluntária) é uma chamada autenticada normal, com refresh compartilhado', () => {
    const body = { currentPassword: 'a', newPassword: 'b', confirmPassword: 'b' }
    void changePasswordApi(body)
    expect(apiRequest).toHaveBeenCalledWith('/auth/change-password', { method: 'POST', body })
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

  it('requestPasswordResetApi é público, só apara o login (mantém a caixa) e erra só na tela', () => {
    void requestPasswordResetApi('  Op@X.com ')
    expect(apiRequest).toHaveBeenCalledWith('/auth/password-reset/request', {
      method: 'POST',
      body: { login: 'Op@X.com' },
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

  describe('loginApi', () => {
    const tokens = { accessToken: 'a', refreshToken: 'r' }
    const sentLogins = () =>
      vi
        .mocked(apiRequest)
        .mock.calls.map(([, options]) => (options?.body as { login: string }).login)

    it('manda o login só aparado e, aceito, não tenta de novo', async () => {
      vi.mocked(apiRequest).mockResolvedValueOnce(tokens)
      await expect(loginApi({ login: ' Op@X.com ', password: 'p' })).resolves.toEqual(tokens)
      expect(sentLogins()).toEqual(['Op@X.com'])
    })

    it('credenciais recusadas (401 sem code) com maiúsculas: tenta de novo em minúsculas', async () => {
      vi.mocked(apiRequest)
        .mockRejectedValueOnce(new ApiError({ message: 'x', status: 401 }))
        .mockResolvedValueOnce(tokens)
      await expect(loginApi({ login: 'Op@x.com', password: 'p' })).resolves.toEqual(tokens)
      expect(sentLogins()).toEqual(['Op@x.com', 'op@x.com'])
    })

    it('já em minúsculas, 401 com code ou outro erro: uma tentativa só', async () => {
      const refused = new ApiError({ message: 'x', status: 401 })
      vi.mocked(apiRequest).mockRejectedValueOnce(refused)
      await expect(loginApi({ login: 'op@x.com', password: 'p' })).rejects.toBe(refused)

      const expired = new ApiError({
        message: 'x',
        status: 401,
        code: 'TEMPORARY_PASSWORD_EXPIRED',
      })
      vi.mocked(apiRequest).mockRejectedValueOnce(expired)
      await expect(loginApi({ login: 'Op@x.com', password: 'p' })).rejects.toBe(expired)

      const down = new ApiError({ message: 'x', status: 503 })
      vi.mocked(apiRequest).mockRejectedValueOnce(down)
      await expect(loginApi({ login: 'Op@x.com', password: 'p' })).rejects.toBe(down)

      expect(sentLogins()).toEqual(['op@x.com', 'Op@x.com', 'Op@x.com'])
    })
  })
})
