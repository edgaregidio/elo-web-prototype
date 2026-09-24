import { env } from '../../../config/env'
import { ApiError } from './api-error'
import { reportApiUnavailable } from './api-events'
import {
  getTokens,
  saveTokens,
  clearTokens,
  validateAuthTokens,
} from '../../features/auth/storage/token-storage'

const DEFAULT_TIMEOUT_MS = env.apiTimeoutMs ?? 15_000
export const AUTH_SESSION_EXPIRED_EVENT = 'pagana:auth-session-expired'
/**
 * Disparado no primeiro 403 `NO_ACTIVE_MEMBERSHIP` de uma requisição
 * autenticada. É a sessão que está sem vínculo, não a tela que chamou — por
 * isso vira evento para o AuthProvider e não um erro tratado lista a lista.
 */
export const AUTH_NO_ACTIVE_MEMBERSHIP_EVENT = 'pagana:auth-no-active-membership'
/**
 * Disparado num 403 `PASSWORD_CHANGE_REQUIRED` de requisição autenticada: o
 * administrador marcou a conta e a sessão não serve mais para nada (PP-45).
 */
export const AUTH_PASSWORD_CHANGE_REQUIRED_EVENT = 'pagana:auth-password-change-required'

let isRefreshing = false
let failedQueue: Array<{
  resolve: (token: string) => void
  reject: (error: unknown) => void
}> = []

function processQueue(error: unknown, token: string | null = null) {
  for (const promise of failedQueue) {
    if (error) {
      promise.reject(error)
    } else if (token) {
      promise.resolve(token)
    }
  }

  failedQueue = []
}

function reportSessionExpired() {
  window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT))
}

function reportNoActiveMembership() {
  window.dispatchEvent(new Event(AUTH_NO_ACTIVE_MEMBERSHIP_EVENT))
}

function reportPasswordChangeRequired() {
  window.dispatchEvent(new Event(AUTH_PASSWORD_CHANGE_REQUIRED_EVENT))
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  timeoutMs?: number
  skipHealthNotification?: boolean
  skipAuth?: boolean
  authRetryAttempted?: boolean
}

export function createRequestUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`

  /*
   * O caminho `/api` existe SÓ em desenvolvimento: é o proxy declarado em
   * `vite.config.ts`, que evita CORS enquanto o front roda no dev server.
   *
   * Num build de produção não há proxy — o bundle é estático e servido por
   * CDN. Usar `/api` ali faria a chamada bater no próprio domínio do front,
   * que responde `index.html` para qualquer rota desconhecida (fallback de
   * SPA). O sintoma seria "a API devolveu HTML", que não parece um erro de
   * configuração de URL.
   */
  const useDevProxy = import.meta.env.DEV && env.apiUrl.startsWith('http')
  const baseUrl = useDevProxy ? '/api' : env.apiUrl

  return `${baseUrl}${normalizedPath}`
}

async function parseResponseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined
  }

  const contentType = response.headers.get('content-type')
  if (contentType?.includes('application/json')) {
    return response.json()
  }

  return response.text() || undefined
}

function shouldNotifyHealth(error: ApiError): boolean {
  return error.isNetworkError || error.isServerError
}

async function executeRefresh(): Promise<string> {
  const tokens = getTokens()
  if (!tokens?.refreshToken) {
    clearTokens()
    reportSessionExpired()
    throw new ApiError({ message: 'Sessão expirada', status: 401 })
  }

  let responseBody: unknown
  try {
    responseBody = await apiRequest<unknown>('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: tokens.refreshToken },
      skipAuth: true,
    })
  } catch (error) {
    if (error instanceof ApiError && (error.isUnauthorized || error.isForbidden)) {
      clearTokens()
      reportSessionExpired()
    }
    throw error
  }

  const newTokens = responseBody as { accessToken: string; refreshToken: string }
  if (!validateAuthTokens(newTokens)) {
    clearTokens()
    reportSessionExpired()
    throw new ApiError({
      message: 'Resposta de renovação inválida',
      status: 401,
      responseBody,
    })
  }

  saveTokens(newTokens)
  return newTokens.accessToken
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const {
    body,
    timeoutMs = Number(DEFAULT_TIMEOUT_MS),
    skipHealthNotification = false,
    skipAuth = false,
    authRetryAttempted = false,
    signal: externalSignal,
    headers: customHeaders,
    ...requestOptions
  } = options

  const timeoutController = new AbortController()

  const timeoutId = window.setTimeout(() => {
    timeoutController.abort(new DOMException('Tempo limite da requisição excedido', 'TimeoutError'))
  }, timeoutMs)

  const signal = externalSignal
    ? AbortSignal.any([externalSignal, timeoutController.signal])
    : timeoutController.signal

  const tokens = !skipAuth ? getTokens() : null

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(body !== undefined && { 'Content-Type': 'application/json' }),
    ...(tokens?.accessToken && { Authorization: `Bearer ${tokens.accessToken}` }),
    ...(customHeaders as Record<string, string>),
  }

  try {
    const response = await fetch(createRequestUrl(path), {
      ...requestOptions,
      signal,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })

    const responseBody = await parseResponseBody(response)

    if (response.status === 401 && !skipAuth && path !== '/auth/refresh') {
      if (authRetryAttempted) {
        clearTokens()
        reportSessionExpired()
        throw new ApiError({
          message: 'Sessão expirada',
          status: 401,
          responseBody,
        })
      }

      if (isRefreshing) {
        return new Promise<string>((resolve, reject) => {
          failedQueue.push({ resolve, reject })
        }).then((newAccessToken) => {
          return apiRequest<T>(path, {
            ...options,
            authRetryAttempted: true,
            headers: {
              ...customHeaders,
              Authorization: `Bearer ${newAccessToken}`,
            },
          })
        })
      }

      isRefreshing = true

      try {
        const newAccessToken = await executeRefresh()
        processQueue(null, newAccessToken)

        return await apiRequest<T>(path, {
          ...options,
          authRetryAttempted: true,
          headers: {
            ...customHeaders,
            Authorization: `Bearer ${newAccessToken}`,
          },
        })
      } catch (refreshError) {
        processQueue(refreshError, null)
        throw refreshError
      } finally {
        isRefreshing = false
      }
    }

    if (!response.ok) {
      const error = new ApiError({
        message: `A API respondeu com status ${response.status}`,
        status: response.status,
        responseBody,
      })

      if (!skipHealthNotification && shouldNotifyHealth(error)) {
        reportApiUnavailable()
      }

      if (!skipAuth && error.isNoActiveMembership) {
        reportNoActiveMembership()
      }

      if (!skipAuth && error.isPasswordChangeRequired) {
        reportPasswordChangeRequired()
      }

      throw error
    }

    return responseBody as T
  } catch (error) {
    if (error instanceof ApiError) throw error

    const apiError = new ApiError({
      message: error instanceof Error ? error.message : 'Não foi possível realizar a requisição',
      cause: error,
    })

    if (!skipHealthNotification) reportApiUnavailable()

    throw apiError
  } finally {
    window.clearTimeout(timeoutId)
  }
}
