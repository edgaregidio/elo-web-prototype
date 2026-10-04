import { env } from '../../../config/env'
import { AUTH_ERROR_CODES, ApiError, readApiErrorBody } from './api-error'
import { reportApiUnavailable } from './api-events'
import { recordServerDate } from './server-clock'
import {
  getTokens,
  saveTokens,
  clearTokens,
  validateAuthTokens,
} from '../../features/auth/storage/token-storage'

const DEFAULT_TIMEOUT_MS = env.apiTimeoutMs ?? 15_000
export const AUTH_SESSION_EXPIRED_EVENT = 'pagana:auth-session-expired'
/**
 * A sessão acabou sem ser recusada pela API: os tokens sumiram do storage
 * (logout nesta aba com requisição em voo, ou em outra aba). Fim silencioso —
 * sem o aviso "sua sessão expirou", que seria falso.
 */
export const AUTH_SESSION_ENDED_EVENT = 'pagana:auth-session-ended'
/**
 * Disparado no primeiro 403 `NO_ACTIVE_MEMBERSHIP` de uma requisição
 * autenticada. É a sessão que está sem vínculo, não a tela que chamou — por
 * isso vira evento para o AuthProvider e não um erro tratado lista a lista.
 */
export const AUTH_NO_ACTIVE_MEMBERSHIP_EVENT = 'pagana:auth-no-active-membership'

/**
 * O refresh em voo, compartilhado (single-flight): quem precisar de um access
 * token novo enquanto um refresh já está em andamento espera ESTE, em vez de
 * gastar o refresh token uma segunda vez.
 */
let refreshInFlight: Promise<string> | null = null

function reportSessionExpired() {
  window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT))
}

function reportSessionEnded() {
  window.dispatchEvent(new Event(AUTH_SESSION_ENDED_EVENT))
}

/**
 * Troca de credencial em voo (a troca voluntária de senha). Enquanto ela não
 * termina, uma recusa de refresh não derruba a sessão na hora: se a troca
 * for aceita, o par novo que ela grava É a sessão (e o refresh antigo foi
 * recusado justamente porque a troca revogou o par velho); se falhar, aí sim
 * a recusa vale. Ver `deferSessionRefusalsUntil`.
 */
let pendingCredentialChange: Promise<unknown> | null = null

/**
 * Registra uma troca de credencial em voo: recusas de refresh que chegarem
 * antes de ela terminar só são decididas depois (ver `executeRefresh`).
 */
export function deferSessionRefusalsUntil<T>(operation: Promise<T>): Promise<T> {
  const tracked = operation.finally(() => {
    if (pendingCredentialChange === tracked) pendingCredentialChange = null
  })
  pendingCredentialChange = tracked
  return tracked
}

function reportNoActiveMembership() {
  window.dispatchEvent(new Event(AUTH_NO_ACTIVE_MEMBERSHIP_EVENT))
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

/**
 * O refresh recusou a sessão? Qualquer 4xx (refresh token vencido, revogado
 * — inclusive pela conta marcada pelo administrador, que só incrementa o
 * `tokenVersion` —, mal formado), exceto 408 e 429, que dizem só que o
 * pedido não foi processado agora. Rede, timeout e 5xx também não decidem
 * nada: o refresh token pode continuar valendo. A restauração da sessão no
 * AuthProvider usa a MESMA regra.
 */
export function isRefreshRefusal(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status !== undefined &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408 &&
    error.status !== 429
  )
}

/**
 * Outro caminho gravou um par novo enquanto este refresh estava em voo (a
 * troca voluntária de senha — cujo `tokenVersion` novo faz o refresh antigo
 * voltar 401 —, outro refresh ou outra aba). A resposta do refresh antigo não
 * decide mais nada: devolve o access token vigente para a requisição seguir
 * com ele. `undefined` = o par não mudou (ou sumiu), segue o fluxo normal.
 */
function replacedAccessToken(sentRefreshToken: string): string | undefined {
  const current = getTokens()
  if (!current || current.refreshToken === sentRefreshToken) return undefined
  return current.accessToken
}

async function executeRefresh(): Promise<string> {
  const tokens = getTokens()
  if (!tokens) {
    // Storage vazio ou com o par pela metade (`getTokens` só devolve o par
    // completo): limpa o resto e encerra em silêncio — é logout (nesta aba
    // com requisição em voo, ou em outra), não sessão expirada.
    clearTokens()
    reportSessionEnded()
    throw new ApiError({ message: 'Sessão encerrada', status: 401 })
  }

  const sentRefreshToken = tokens.refreshToken
  let responseBody: unknown
  try {
    responseBody = await apiRequest<unknown>('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: sentRefreshToken },
      skipAuth: true,
    })
  } catch (error) {
    const replaced = replacedAccessToken(sentRefreshToken)
    if (replaced !== undefined) return replaced
    if (isRefreshRefusal(error)) {
      const refuse = () => {
        // Só se o par recusado ainda é o guardado: um par novo (troca aceita,
        // outra aba) é outra sessão, que a recusa do antigo não derruba.
        if (getTokens()?.refreshToken !== sentRefreshToken) return
        clearTokens()
        reportSessionExpired()
      }
      if (pendingCredentialChange) {
        // A troca voluntária em voo decide: aceita, grava o par novo e a
        // recusa não vale; falha, a recusa vale. Sem esperar aqui — a própria
        // troca pode estar esperando este refresh.
        void pendingCredentialChange.then(refuse, refuse)
      } else {
        refuse()
      }
    }
    throw error
  }

  const replaced = replacedAccessToken(sentRefreshToken)
  if (replaced !== undefined) return replaced
  if (getTokens() === null) {
    // Logout (aqui ou em outra aba) durante o refresh: a resposta não
    // ressuscita a sessão, e o fim é silencioso.
    reportSessionEnded()
    throw new ApiError({ message: 'Sessão encerrada', status: 401 })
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

/**
 * Renova o access token sob o lock compartilhado: chamadas simultâneas fazem
 * UM único `POST /auth/refresh`. É a única porta de renovação do app — nenhum
 * outro caminho deve chamar `/auth/refresh` por conta própria.
 */
export function refreshAccessToken(): Promise<string> {
  refreshInFlight ??= executeRefresh().finally(() => {
    refreshInFlight = null
  })
  return refreshInFlight
}

/**
 * 401 com estes `code`s é resposta da operação, não sessão vencida: não entra
 * no ciclo de refresh. Lista explícita (e não "qualquer 401 com `code`"): se
 * um filtro global um dia embrulhar o 401 do guard de JWT num corpo com
 * `code`, o token vencido continua sendo renovado.
 * - `CURRENT_PASSWORD_INVALID`: a API atual responde 422, mas versões
 *   anteriores do contrato respondiam 401 — nunca é sessão vencida.
 * (`TEMPORARY_PASSWORD_EXPIRED` não entra: só o `/auth/login` o devolve, e
 * ele vai com `skipAuth`, fora deste ciclo.)
 */
const DOMAIN_UNAUTHORIZED_CODES: ReadonlySet<string> = new Set([
  AUTH_ERROR_CODES.CURRENT_PASSWORD_INVALID,
])

function isSessionUnauthorized(responseBody: unknown): boolean {
  const { code } = readApiErrorBody(responseBody)
  return code === undefined || !DOMAIN_UNAUTHORIZED_CODES.has(code)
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
  // O access token que ESTA requisição leva (o da repetição vem nos headers).
  const sentAuthorization =
    (customHeaders as Record<string, string> | undefined)?.Authorization ??
    (tokens?.accessToken ? `Bearer ${tokens.accessToken}` : undefined)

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

    // Relógio do servidor para validades vindas da API (ver server-clock.ts):
    // só resposta que nenhum cache HTTP poderia ter servido.
    const method = (requestOptions.method ?? 'GET').toUpperCase()
    if (response.ok && (method !== 'GET' || requestOptions.cache === 'no-store')) {
      recordServerDate(response.headers.get('date'))
    }

    const responseBody = await parseResponseBody(response)

    if (
      response.status === 401 &&
      !skipAuth &&
      path !== '/auth/refresh' &&
      isSessionUnauthorized(responseBody)
    ) {
      // Outro caminho já gravou um par novo depois do envio (refresh, troca
      // voluntária, outra aba)? O 401 é do token velho: repete UMA vez com o
      // vigente, sem gastar refresh — e, se já repetiu, não derruba a sessão
      // que o outro caminho acabou de gravar.
      const current = getTokens()
      const pairChanged = current !== null && `Bearer ${current.accessToken}` !== sentAuthorization
      if (pairChanged && !authRetryAttempted) {
        return await apiRequest<T>(path, {
          ...options,
          authRetryAttempted: true,
          headers: { ...customHeaders, Authorization: `Bearer ${current.accessToken}` },
        })
      }
      if (authRetryAttempted) {
        if (!pairChanged) {
          clearTokens()
          reportSessionExpired()
        }
        throw new ApiError({
          message: 'Sessão expirada',
          status: 401,
          responseBody,
        })
      }

      const newAccessToken = await refreshAccessToken()
      return await apiRequest<T>(path, {
        ...options,
        authRetryAttempted: true,
        headers: {
          ...customHeaders,
          Authorization: `Bearer ${newAccessToken}`,
        },
      })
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
