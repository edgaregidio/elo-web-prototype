import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  changePasswordApi,
  changePasswordWithRestrictedTokenApi,
  confirmPasswordResetApi,
  loginApi,
  requestPasswordResetApi,
  updateMeApi,
} from './auth-api'
import { ApiError } from '../../../lib/api/api-error'
import { isPasswordChangeRequired } from '../types/auth.types'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('auth-api (PP-45)', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('changePasswordApi (troca voluntária) é autenticada e leva a trava que o chamador segura', () => {
    const body = { currentPassword: 'a', newPassword: 'b', confirmPassword: 'b' }
    const lock = {
      session: { tokens: null, generation: 0, owner: null },
      save: vi.fn(),
      clear: vi.fn(),
    }
    void changePasswordApi(body, lock)
    expect(apiRequest).toHaveBeenCalledWith('/auth/change-password', {
      op: 'auth.changePassword',
      method: 'POST',
      body,
      lock,
    })
  })

  it('changePasswordWithRestrictedTokenApi manda o token restrito explícito e pula o ciclo de refresh', () => {
    const body = { currentPassword: 'a', newPassword: 'b', confirmPassword: 'b' }
    void changePasswordWithRestrictedTokenApi(body, 'token-x')
    expect(apiRequest).toHaveBeenCalledWith('/auth/change-password', {
      op: 'auth.changePassword',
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

  it('requestPasswordResetApi é público, manda o e-mail cru no campo `login` (PP-424, transição; a API apara e resolve a caixa) e erra só na tela', () => {
    void requestPasswordResetApi('  Op@X.com ')
    expect(apiRequest).toHaveBeenCalledWith('/auth/password-reset/request', {
      op: 'auth.passwordResetRequest',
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
      op: 'auth.passwordResetConfirm',
      method: 'POST',
      body,
      skipAuth: true,
      skipHealthNotification: true,
    })
  })

  it('loginApi manda o e-mail cru no campo `login` (PP-424, transição; sem `email`), numa tentativa só', async () => {
    vi.mocked(apiRequest).mockRejectedValueOnce(
      new ApiError({
        op: 'auth.login',
        userMessage: 'x',
        technicalMessage: 'x',
        status: 401,
      }),
    )
    await expect(loginApi({ email: ' Op@X.com ', password: 'p' })).rejects.toBeInstanceOf(ApiError)
    expect(apiRequest).toHaveBeenCalledTimes(1)
    expect(apiRequest).toHaveBeenCalledWith('/auth/login', {
      op: 'auth.login',
      method: 'POST',
      body: { login: ' Op@X.com ', password: 'p' },
      skipHealthNotification: false,
      skipAuth: true,
    })
  })

  it('updateMeApi (PP-736) faz PATCH /auth/me só com os campos informados', () => {
    void updateMeApi({ avatarKey: 'avatars/u1/a.jpg' })
    expect(apiRequest).toHaveBeenCalledWith('/auth/me', {
      op: 'auth.updateMeAvatar',
      method: 'PATCH',
      body: { avatarKey: 'avatars/u1/a.jpg' },
    })
    void updateMeApi({ avatarKey: null })
    expect(apiRequest).toHaveBeenLastCalledWith('/auth/me', {
      op: 'auth.updateMeAvatar',
      method: 'PATCH',
      body: { avatarKey: null },
    })
  })

  it('updateMeApi (PP-747) manda o telefone em E.164 e null para apagar', () => {
    void updateMeApi({ phone: '+5511987654321' })
    expect(apiRequest).toHaveBeenLastCalledWith('/auth/me', {
      op: 'auth.updateMe',
      method: 'PATCH',
      body: { phone: '+5511987654321' },
    })
    void updateMeApi({ phone: null })
    expect(apiRequest).toHaveBeenLastCalledWith('/auth/me', {
      op: 'auth.updateMe',
      method: 'PATCH',
      body: { phone: null },
    })
  })
})
