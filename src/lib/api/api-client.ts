import { env } from '../../../config/env'
import { ApiError } from './api-error'
import type { ApiOperation } from '../errors/operations'
import { httpError, networkError, timeoutError, unreadableResponseError } from '../errors/factory'
import { reportApiUnavailable } from './api-events'
import {
  getTokens,
  saveTokens,
  clearTokens,
  validateAuthTokens,
} from '../../features/auth/storage/token-storage'

export const DEFAULT_TIMEOUT_MS = Number(env.apiTimeoutMs ?? 15_000)
export const AUTH_SESSION_EXPIRED_EVENT = 'pagana:auth-session-expired'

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

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  /**
   * Qual operação de domínio esta chamada é. É a chave da camada 2 do
   * dicionário de erros — sem ela, um 404 de extrato e um 404 de voucher
   * recebem a mesma frase genérica. Ver `src/lib/errors/operations.ts`.
   */
  op: ApiOperation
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
   * configuração de URL — e que agora vira um `UnreadableResponseError`
   * explícito, em vez de um corpo de texto seguindo adiante como se fosse o
   * payload esperado.
   */
  const useDevProxy = import.meta.env.DEV && env.apiUrl.startsWith('http')
  const baseUrl = useDevProxy ? '/api' : env.apiUrl

  return `${baseUrl}${normalizedPath}`
}

async function parseResponseBody(response: Response, op: ApiOperation): Promise<unknown> {
  if (response.status === 204) {
    return undefined
  }

  const contentType = response.headers.get('content-type')

  if (contentType?.includes('application/json')) {
    try {
      return await response.json()
    } catch (error) {
      // Um corpo malformado numa resposta de ERRO não pode impedir o caminho
      // de `!response.ok` (saúde/refresh) de rodar — só a resposta de SUCESSO
      // ilegível é, de fato, inesperada a ponto de merecer o tipo próprio.
      if (!response.ok) return undefined

      throw unreadableResponseError(op, {
        status: response.status,
        cause: error,
        technicalMessage: 'corpo anunciado como JSON não pôde ser interpretado',
      })
    }
  }

  const text = await response.text()
  if (!text) return undefined

  // Mesma lógica: um corpo em texto (página HTML de proxy/balanceador) numa
  // resposta de erro segue para `!response.ok` construir o `httpError` — é
  // exatamente o "caso real" que este arquivo documenta, e precisa passar
  // por `reportApiUnavailable()`/pelo refresh de 401 como qualquer outro erro
  // HTTP. Só em sucesso (2xx) um corpo em texto é de fato ilegível: `apiRequest`
  // só fala JSON, e o único consumidor de resposta não-JSON é
  // `downloadVoucherPdf`, que usa `fetch` direto.
  if (!response.ok) return text

  throw unreadableResponseError(op, {
    status: response.status,
    responseBody: text,
    technicalMessage: `resposta ${contentType ?? 'sem content-type'} onde se esperava JSON`,
  })
}

/**
 * Reusado por `downloadVoucherPdf` (`vouchers-api.ts`), que fala com a API
 * direto por `fetch` em vez de `apiRequest` — precisa da mesma regra pra
 * decidir quando acionar `reportApiUnavailable()`.
 */
export function shouldNotifyHealth(error: ApiError): boolean {
  return error.isNetworkError || error.isServerError
}

async function executeRefresh(): Promise<string> {
  const tokens = getTokens()
  if (!tokens?.refreshToken) {
    clearTokens()
    reportSessionExpired()
    throw httpError('auth.refresh', 401, { technicalMessage: 'no refresh token stored' })
  }

  let responseBody: unknown
  try {
    responseBody = await apiRequest<unknown>('/auth/refresh', {
      op: 'auth.refresh',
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
    throw httpError('auth.refresh', 401, {
      technicalMessage: 'refresh respondeu com um par de tokens inválido',
      responseBody,
    })
  }

  saveTokens(newTokens)
  return newTokens.accessToken
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions): Promise<T> {
  const {
    op,
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipHealthNotification = false,
    skipAuth = false,
    authRetryAttempted = false,
    signal: externalSignal,
    headers: customHeaders,
    ...requestOptions
  } = options

  const timeoutController = new AbortController()

  // Guardar que o abort foi NOSSO é o que separa timeout de falha de rede:
  // sem isso as duas chegam ao `catch` final como a mesma rejeição do `fetch`.
  let timedOut = false
  const timeoutId = window.setTimeout(() => {
    timedOut = true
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

    const responseBody = await parseResponseBody(response, op)

    if (response.status === 401 && !skipAuth && path !== '/auth/refresh') {
      if (authRetryAttempted) {
        clearTokens()
        reportSessionExpired()
        throw httpError(op, 401, {
          technicalMessage: 'ainda 401 depois de renovar o token',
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
      // `responseBody` chega como `string` quando o corpo não é JSON (página
      // de proxy/balanceador) — `parsed` só faz sentido para o caso JSON.
      const parsed =
        typeof responseBody === 'string'
          ? undefined
          : (responseBody as { message?: string | string[]; code?: string } | undefined)
      const technicalMessage =
        typeof responseBody === 'string' && responseBody
          ? responseBody.slice(0, 500)
          : Array.isArray(parsed?.message)
            ? parsed.message.join(', ')
            : (parsed?.message ?? `HTTP ${response.status}`)

      const error = httpError(op, response.status, {
        technicalMessage,
        code: parsed?.code,
        responseBody,
      })

      if (!skipHealthNotification && shouldNotifyHealth(error)) {
        reportApiUnavailable()
      }

      throw error
    }

    return responseBody as T
  } catch (error) {
    if (error instanceof ApiError) throw error

    // Aqui o `fetch` rejeitou sem resposta nenhuma — ou o nosso abort disparou.
    const normalized = timedOut ? timeoutError(op, timeoutMs) : networkError(op, error)

    if (!skipHealthNotification) reportApiUnavailable()

    throw normalized
  } finally {
    window.clearTimeout(timeoutId)
  }
}
