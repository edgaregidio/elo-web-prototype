import { apiRequest } from '../../../lib/api/api-client'
import type {
  AuthTokens,
  ChangePasswordInput,
  LoginCredentials,
  LoginResponse,
  RefreshTokenCredentials,
  User,
} from '../types/auth.types'

export async function loginApi(credentials: LoginCredentials): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: credentials,
    skipHealthNotification: false,
    skipAuth: true,
  })
}

/**
 * Sempre `skipAuth` + bearer explícito: o token pode ser o RESTRITO (troca
 * obrigatória) ou o da sessão (troca voluntária). Em nenhum dos dois casos um
 * 401 deve disparar o ciclo de refresh — `CURRENT_PASSWORD_INVALID` é erro de
 * campo, não sessão vencida.
 */
export async function changePasswordApi(body: ChangePasswordInput, bearer: string): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/auth/change-password', {
    method: 'POST',
    body,
    skipAuth: true,
    headers: { Authorization: `Bearer ${bearer}` },
  })
}

export async function refreshTokenApi(credentials: RefreshTokenCredentials): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/auth/refresh', {
    method: 'POST',
    body: credentials,
    skipHealthNotification: false,
    skipAuth: true,
  })
}

export async function getMeApi(): Promise<User> {
  return apiRequest<User>('/auth/me')
}

/**
 * PP-40. Público; a API responde sempre o mesmo 202 (anti-enumeração).
 * Só `trim()`: a caixa fica como o usuário digitou. A API tenta primeiro o
 * login exato e só depois cai para a comparação sem caixa; normalizar aqui
 * faria dois logins que diferem só na caixa caírem na conta errada.
 */
export async function requestPasswordResetApi(login: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/auth/password-reset/request', {
    method: 'POST',
    body: { login: login.trim() },
    skipAuth: true,
  })
}

/** PP-40. Público; 204 em sucesso. Não autentica — o usuário volta ao login. */
export async function confirmPasswordResetApi(body: {
  token: string
  newPassword: string
  confirmPassword: string
}): Promise<void> {
  return apiRequest<void>('/auth/password-reset/confirm', {
    method: 'POST',
    body,
    skipAuth: true,
  })
}
