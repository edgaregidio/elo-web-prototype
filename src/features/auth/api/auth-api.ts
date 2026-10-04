import { apiRequest } from '../../../lib/api/api-client'
import type {
  AuthTokens,
  LoginCredentials,
  RefreshTokenCredentials,
  User,
} from '../types/auth.types'

export async function loginApi(credentials: LoginCredentials): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/auth/login', {
    method: 'POST',
    body: credentials,
    skipHealthNotification: false,
    skipAuth: true,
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
  // `no-store`: roda a cada abertura do app e é a primeira resposta cujo
  // `Date` pode acertar o relógio do servidor (ver server-clock.ts).
  return apiRequest<User>('/auth/me', { cache: 'no-store' })
}
