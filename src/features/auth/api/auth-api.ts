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
 * Troca VOLUNTÁRIA (`/conta`): chamada autenticada normal. O access token
 * vencido é renovado pelo ciclo compartilhado do `api-client`; um 401 com
 * `code` (`CURRENT_PASSWORD_INVALID`) não entra nesse ciclo e chega à tela.
 */
export async function changePasswordApi(body: ChangePasswordInput): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/auth/change-password', { method: 'POST', body })
}

/**
 * Troca OBRIGATÓRIA (`/trocar-senha`): `skipAuth` + o token RESTRITO como
 * bearer explícito. Ele não renova — um 401 aqui é a troca expirada, nunca
 * motivo para chamar `/auth/refresh`.
 */
export async function changePasswordWithRestrictedTokenApi(
  body: ChangePasswordInput,
  restrictedToken: string,
): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/auth/change-password', {
    method: 'POST',
    body,
    skipAuth: true,
    headers: { Authorization: `Bearer ${restrictedToken}` },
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
