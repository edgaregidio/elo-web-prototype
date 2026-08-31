import { apiRequest } from '../../../lib/api/api-client'
import type {
  AuthTokens,
  LoginCredentials,
  RefreshTokenCredentials,
  User,
} from '../types/auth.types'

export async function loginApi(credentials: LoginCredentials): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/auth/login', {
    op: 'auth.login',
    method: 'POST',
    body: credentials,
    skipHealthNotification: false,
    skipAuth: true,
  })
}

export async function refreshTokenApi(credentials: RefreshTokenCredentials): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/auth/refresh', {
    op: 'auth.refresh',
    method: 'POST',
    body: credentials,
    skipHealthNotification: false,
    skipAuth: true,
  })
}

export async function getMeApi(): Promise<User> {
  return apiRequest<User>('/auth/me', { op: 'auth.me' })
}
