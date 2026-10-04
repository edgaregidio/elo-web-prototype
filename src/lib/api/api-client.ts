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
import { currentSessionEpoch, tokenSubject } from '../../features/auth/storage/session-epoch'

const DEFAULT_TIMEOUT_MS = env.apiTimeoutMs ?? 15_000
export const AUTH_SESSION_EXPIRED_EVENT = 'pagana:auth-session-expired'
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
 * O par guardado mudou enquanto o refresh estava em voo — a troca voluntária
 * de senha gravou um par novo (e o `tokenVersion` incrementado faz o refresh
 * antigo voltar 401), ou houve logout. A resposta do refresh antigo não
 * decide mais nada: nem apaga, nem sobrescreve, nem anuncia fim de sessão.
 * Devolve o access token vigente para a requisição seguir com ele; sem
 * sessão, lança 401 calado. `undefined` = o par não mudou, segue o fluxo.
 */
function supersededAccessToken(sent: RefreshStart): string | undefined {
  const current = getTokens()
  if (current?.refreshToken === sent.refreshToken) return undefined
  if (current?.accessToken) {
    // Outra sessão (logout + novo login nesta aba, ou outra conta entrando
    // em outra aba): a requisição era da sessão anterior e não pode ser
    // refeita com a credencial de outra. 401 calado — sem anunciar fim de
    // sessão, que derrubaria a sessão nova.
    if (
      currentSessionEpoch() !== sent.epoch ||
      tokenSubject(current.accessToken) !== sent.subject
    ) {
      throw new ApiError({ message: 'Sessão trocada', status: 401 })
    }
    return current.accessToken
  }
  // O par sumiu durante o refresh: logout nesta aba ou em outra. Anuncia
  // sempre — o AuthProvider ignora o evento quando já não há usuário na tela
  // (logout aqui) e leva ao login quando ainda há (storage limpo por outra aba).
  reportSessionExpired()
  throw new ApiError({ message: 'Sessão encerrada', status: 401 })
}

/** A sessão que pediu o refresh: o par enviado, sua época e seu dono. */
interface RefreshStart {
  refreshToken: string
  epoch: number
  subject: string | null
}

async function executeRefresh(): Promise<string> {
  const tokens = getTokens()
  if (!tokens) {
    // Storage vazio (`getTokens` só devolve o par completo): logout nesta aba
    // com requisição em voo, ou em outra aba. Mesma regra de cima: anuncia, e
    // o AuthProvider decide pelo usuário que ainda está (ou não) na tela.
    reportSessionExpired()
    throw new ApiError({ message: 'Sessão expirada', status: 401 })
  }

  const sent: RefreshStart = {
    refreshToken: tokens.refreshToken,
    epoch: currentSessionEpoch(),
    subject: tokenSubject(tokens.accessToken),
  }
  let responseBody: unknown
  try {
    responseBody = await apiRequest<unknown>('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: sent.refreshToken },
      skipAuth: true,
    })
  } catch (error) {
    const superseded = supersededAccessToken(sent)
    if (superseded !== undefined) return superseded
    // Só 401/403 dizem que a sessão acabou. Rede, timeout e 5xx relançam e
    // MANTÊM os tokens: o refresh token pode continuar valendo.
    // Conta marcada pelo administrador durante a sessão também cai aqui: a API
    // só incrementa o `tokenVersion`, e o refresh volta 401 SEM `code` — o
    // login mostra o aviso genérico de sessão encerrada (PP-45).
    if (error instanceof ApiError && (error.isUnauthorized || error.isForbidden)) {
      clearTokens()
      reportSessionExpired()
    }
    throw error
  }

  const superseded = supersededAccessToken(sent)
  if (superseded !== undefined) return superseded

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
      if (authRetryAttempted) {
        clearTokens()
        reportSessionExpired()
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
