import { env } from '../../../config/env'
import { AUTH_ERROR_CODES, ApiError, parseRetryAfter, readApiErrorBody } from './api-error'
import type { ApiOperation } from '../errors/operations'
import { httpError, networkError, timeoutError, unreadableResponseError } from '../errors/factory'
import { reportApiUnavailable } from './api-events'
import {
  isSameOwner,
  isStillMine,
  readEndReason,
  readSession,
  withAuthLock,
  type AuthLock,
  type SessionEndReason,
  type SessionSnapshot,
} from '../../features/auth/storage/token-store'
import { readFreshTokens } from '../../features/auth/storage/token-storage'
import { downloadBlob, parseContentDispositionFilename } from '../download'

export const DEFAULT_TIMEOUT_MS = Number(env.apiTimeoutMs ?? 15_000)
export const AUTH_SESSION_EXPIRED_EVENT = 'pagana:auth-session-expired'
/**
 * A sessão acabou sem ser recusada pela API: os tokens sumiram do storage
 * (logout nesta aba com requisição em voo, ou em outra aba). Fim silencioso —
 * sem o aviso "sua sessão expirou", que seria falso.
 */
export const AUTH_SESSION_ENDED_EVENT = 'pagana:auth-session-ended'
/**
 * O par foi limpo por uma troca voluntária de senha aceita (em outra aba) cujo
 * par novo não serviu: o login avisa que a senha já mudou, não "expirou".
 */
export const AUTH_SESSION_PASSWORD_CHANGED_EVENT = 'pagana:auth-session-password-changed'
/**
 * O par foi limpo porque o próprio usuário fez uma escrita sobre a sua conta
 * que a API faz revogar a sessão (PP-180: estabelecimento, `pagana` retirado):
 * o login avisa que os acessos mudaram, não "expirou".
 */
export const AUTH_SESSION_ACCESS_CHANGED_EVENT = 'pagana:auth-session-access-changed'
/** Idem, pela desativação da própria conta: o login diz que ela foi desativada. */
export const AUTH_SESSION_DEACTIVATED_EVENT = 'pagana:auth-session-deactivated'
/**
 * PP-250: o par foi limpo depois que a confirmação de uma troca de e-mail
 * pendente encerrou a sessão (o e-mail é a credencial): o login pede para
 * entrar de novo com o e-mail novo, não "expirou".
 */
export const AUTH_SESSION_EMAIL_CHANGED_EVENT = 'pagana:auth-session-email-changed'
/**
 * PP-250: havia uma troca de e-mail pendente e a sessão foi revogada, mas sem
 * prova de que foi a confirmação dela (a revogação sai de qualquer subida do
 * `tokenVersion`): o login não afirma que o e-mail mudou — aviso neutro.
 */
export const AUTH_SESSION_EMAIL_CHANGE_UNCONFIRMED_EVENT =
  'pagana:auth-session-email-change-unconfirmed'
/**
 * Idem, quando a resposta da escrita se perdeu e a sessão caiu: ela pode ter
 * valido — aviso cauteloso, não "conta desativada".
 */
export const AUTH_SESSION_ACCESS_MAY_HAVE_CHANGED_EVENT =
  'pagana:auth-session-access-may-have-changed'
/**
 * PP-295: o servidor recusou a sessão com `SESSION_REVOKED` sem escrita própria
 * em curso: o login avisa que permissões ou dados da conta mudaram.
 */
export const AUTH_SESSION_REVOKED_EVENT = 'pagana:auth-session-revoked'

/**
 * O motivo gravado na limpeza do par → o evento que o fim de sessão anuncia
 * (e o aviso do login). A ÚNICA tabela: o api-client (`currentOf`) e o
 * provider (evento `storage` de outra aba) leem daqui.
 */
export const END_REASON_OUTCOME = {
  expired: AUTH_SESSION_EXPIRED_EVENT,
  password_changed: AUTH_SESSION_PASSWORD_CHANGED_EVENT,
  access_changed: AUTH_SESSION_ACCESS_CHANGED_EVENT,
  deactivated: AUTH_SESSION_DEACTIVATED_EVENT,
  access_may_have_changed: AUTH_SESSION_ACCESS_MAY_HAVE_CHANGED_EVENT,
  email_changed: AUTH_SESSION_EMAIL_CHANGED_EVENT,
  email_change_unconfirmed: AUTH_SESSION_EMAIL_CHANGE_UNCONFIRMED_EVENT,
  session_revoked: AUTH_SESSION_REVOKED_EVENT,
  logout: AUTH_SESSION_ENDED_EVENT,
} as const satisfies Record<SessionEndReason, string>
/**
 * Disparado no primeiro 403 `NO_ACTIVE_MEMBERSHIP` de uma requisição
 * autenticada. É a sessão que está sem vínculo, não a tela que chamou — por
 * isso vira evento para o AuthProvider e não um erro tratado lista a lista.
 */
export const AUTH_NO_ACTIVE_MEMBERSHIP_EVENT = 'pagana:auth-no-active-membership'

function report(event: string) {
  window.dispatchEvent(new Event(event))
}

/**
 * Não há mais uma sessão desta conta no storage (logout ou outra conta
 * entrou). Não é resposta HTTP: sem status. Determinístico — repetir não muda
 * nada.
 */
export class SessionGoneError extends Error {
  constructor() {
    super('Sessão encerrada')
    this.name = 'SessionGoneError'
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  /**
   * Qual operação de domínio esta chamada é. É a chave da camada 2 do
   * dicionário de erros — sem ela, um 404 de extrato e um 404 de voucher
   * recebem a mesma frase genérica. Ver `src/lib/errors/operations.ts`.
   *
   * Toda função de `src/features/*\/api/` passa um `op` de verdade — nunca
   * omita lá. Opcional aqui só para uma chamada crua de teste a `apiRequest`
   * que não precisa de texto por operação; sem `op`, a cadeia de resolução
   * ainda cai no status ou no genérico, nunca quebra.
   */
  op?: ApiOperation
  body?: unknown
  timeoutMs?: number
  skipHealthNotification?: boolean
  skipAuth?: boolean
  /**
   * Um 401 de sessão volta como veio, sem renovar nem refazer (sem refresh em
   * cadeia): quem chama decide. Ex.: o `/auth/me` que segura a entrada.
   */
  skipRefresh?: boolean
  /**
   * Um 401 de sessão nunca chega ao `/auth/refresh` (PP-24, decisão D: o poll
   * do sino não renova a sessão), mas o resto do ciclo fica: o par que outro
   * caminho gravou durante o voo é reaproveitado (mesma conta, `currentOf`), e
   * o `SESSION_REVOKED` encerra e anuncia — encerrar não é renovar. Com o par
   * desta requisição ainda guardado, o 401 volta como veio, sem limpar nada:
   * quem renova é a navegação. Enquanto esse par for o guardado, a próxima
   * `noRenew` devolve o mesmo 401 sem sair para a rede (ver `pairVerdict`).
   * Com `skipRefresh` junto, vale só o `skipRefresh`.
   */
  noRenew?: boolean
  /** Quantas vezes esta requisição já foi refeita por 401 de sessão (máx. 2). */
  authRetries?: number
  /** Resposta de sucesso como `Blob` (ex.: PDF), em vez de JSON/texto. */
  blob?: boolean
  /**
   * Chamado com os headers de uma resposta `ok`, antes de devolver o corpo.
   * Existe porque `blob: true` devolve só o `Blob` e os headers se perdiam
   * (ex.: `Content-Disposition` do download, PP-283).
   */
  onResponseHeaders?: (headers: Headers) => void
  /**
   * A trava de credencial que o chamador já segura (ex.: a troca de senha):
   * um 401 renova inline, dentro dela, em vez de esperar por si mesmo.
   */
  lock?: AuthLock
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

async function parseResponseBody(
  response: Response,
  op: ApiOperation | undefined,
  blob: boolean,
): Promise<unknown> {
  if (response.status === 204) {
    return undefined
  }
  if (blob && response.ok) return response.blob()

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

/**
 * O par mudou depois de `snapshot`: o vigente vale se for da mesma conta.
 * Logout ou outra conta: não há mais esta sessão (e a resposta antiga não a
 * ressuscita).
 */
function currentOf(snapshot: SessionSnapshot, { announce = true } = {}): string {
  const now = readSession()
  if (now.tokens && isSameOwner(snapshot)) return now.tokens.accessToken
  // Par limpo: o motivo gravado decide o aviso (recusa em outra aba =
  // "expirou"; troca de senha = "a senha já foi alterada"; logout =
  // silêncio). Par de outra conta: sem evento. `announce: false` (refresh
  // `quiet`): só o resultado, para quem chamou decidir.
  if (!now.tokens && announce) report(END_REASON_OUTCOME[readEndReason() ?? 'logout'])
  throw new SessionGoneError()
}

export interface ExpireOptions {
  /** A trava que o chamador já segura. */
  lock?: AuthLock
  /** O motivo gravado para as outras abas (padrão: `'expired'`). */
  reason?: Exclude<SessionEndReason, 'logout'>
}

/**
 * O ÚNICO fim de sessão por recusa: limpa o par se ele ainda é o do `snapshot`
 * (conferido sob a trava; um par novo de outro escritor nunca é apagado).
 * Devolve só se limpou: anunciar e resetar a tela fica com quem chama.
 */
export async function expireIfStillMine(
  snapshot: SessionSnapshot,
  { lock, reason = 'expired' }: ExpireOptions = {},
): Promise<boolean> {
  return withAuthLock(async (held) => {
    if (!isStillMine(snapshot) || !snapshot.tokens) return false
    held.clear(reason)
    return true
  }, lock)
}

/**
 * O refresh recusou a sessão? Só 401/403: o refresh token vencido, revogado
 * (inclusive pela conta marcada pelo administrador) ou de outra conta. Todo o
 * resto — outro 4xx, 5xx, rede, timeout — não decide nada e mantém os tokens.
 * A restauração da sessão no AuthProvider usa a MESMA regra.
 */
export function isRefreshRefusal(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403)
}

export interface RefreshOptions {
  /** Prazo do `POST /auth/refresh` (padrão: o de toda requisição). */
  timeoutMs?: number
  /**
   * Quem chama decide o fim: uma recusa (ou um par ilegível) NÃO limpa o par
   * nem anuncia "expirou", e o par sumido no meio não dispara evento de fim
   * (`currentOf` sem anunciar) — o erro volta para ele, que lê o motivo.
   * Também sem o aviso global de "API fora do ar". É a sondagem da escrita própria
   * (`writeOwnAccount`), que roda com a trava já segura.
   */
  quiet?: boolean
}

/**
 * Renova o access token sob a trava de credencial (entre abas). `sent` é o
 * par com que o chamador falhou: se ele já não é o guardado (outro refresh,
 * troca de senha, outra aba), o par vigente da MESMA conta é a resposta, sem
 * gastar o refresh token — é isso que faz várias requisições simultâneas
 * dispararem um único `POST /auth/refresh`. Nunca devolve o par de outra conta.
 * É a única porta de renovação do app.
 */
export function refreshAccessToken(
  sent: SessionSnapshot = readSession(),
  held?: AuthLock,
  { timeoutMs, quiet = false }: RefreshOptions = {},
): Promise<string> {
  const announce = !quiet
  return withAuthLock(async (lock) => {
    if (!isStillMine(sent)) return currentOf(sent, { announce })
    const current = readSession()
    if (!current.tokens) {
      // Storage vazio ou com o par pela metade: é logout (nesta aba com
      // requisição em voo, ou em outra), não sessão expirada. Em `quiet`, só
      // o resultado: quem chamou decide (não limpa nem anuncia).
      if (!quiet) {
        lock.clear('logout')
        report(AUTH_SESSION_ENDED_EVENT)
      }
      throw new SessionGoneError()
    }

    let responseBody: unknown
    try {
      responseBody = await apiRequest<unknown>('/auth/refresh', {
        op: 'auth.refresh',
        method: 'POST',
        body: { refreshToken: current.tokens.refreshToken },
        skipAuth: true,
        timeoutMs,
        skipHealthNotification: quiet,
      })
    } catch (error) {
      if (!isStillMine(current)) return currentOf(current, { announce })
      // Recusa: `SESSION_REVOKED` sai com o aviso neutro próprio (PP-295:
      // "permissões ou dados da conta mudaram" — o `code` não diz qual
      // escrita, ver `session-refusal.ts`); qualquer outra recusa, "expirou".
      // Em `quiet`, quem chama decide (e rotula).
      if (isRefreshRefusal(error) && !quiet) {
        const reason =
          error instanceof ApiError && error.code === AUTH_ERROR_CODES.SESSION_REVOKED
            ? 'session_revoked'
            : 'expired'
        lock.clear(reason)
        report(END_REASON_OUTCOME[reason])
      }
      throw error
    }
    if (!isStillMine(current)) return currentOf(current, { announce })
    const newTokens = responseBody as { accessToken: string; refreshToken: string }
    // Par que ACABOU de chegar: só a forma, não o `exp` contra o relógio local.
    if (!readFreshTokens(newTokens)) {
      // Fim, também em `quiet`: com o refresh token de uso único (PP-239,
      // voucher-api #395), um 200 já consumiu o refresh token guardado, e o
      // par antigo não serve mais para renovar. Sai como uma recusa (401):
      // em `quiet` sem limpar nem anunciar — quem chamou encerra.
      if (!quiet) {
        lock.clear('expired')
        report(AUTH_SESSION_EXPIRED_EVENT)
      }
      throw httpError('auth.refresh', 401, {
        technicalMessage: 'refresh respondeu com um par de tokens inválido',
        responseBody,
      })
    }
    lock.save(newTokens)
    return newTokens.accessToken
  }, held)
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

/**
 * O 401 é a recusa `SESSION_REVOKED` (PP-295): o `tokenVersion` subiu e o
 * refresh token também já não vale — renovar só gastaria uma ida ao servidor
 * para ouvir a mesma recusa. Casa só pelo `code` (`readApiErrorBody`).
 */
function isSessionRevokedBody(responseBody: unknown): boolean {
  return readApiErrorBody(responseBody).code === AUTH_ERROR_CODES.SESSION_REVOKED
}

/** O erro é um 401 de SESSÃO (token vencido ou revogado), não de domínio? */
export function isSessionUnauthorizedError(error: unknown): boolean {
  return (
    error instanceof ApiError && error.status === 401 && isSessionUnauthorized(error.responseBody)
  )
}

/**
 * O erro é o próprio fim da sessão, que já foi avisado (pelo login): a sessão
 * sumiu, ou a recusa — 401 de sessão ou do refresh — já limpou o par. Quem
 * chamou não mostra uma falha própria por cima.
 */
export function isSessionEndError(error: unknown): boolean {
  return (
    error instanceof SessionGoneError ||
    ((isSessionUnauthorizedError(error) || isRefreshRefusal(error)) && !readSession().tokens)
  )
}

type PairKey = { generation: number; accessToken: string }

/** A identidade do par (`generation` E access token), sem o refresh token. */
function keyOf(snapshot: SessionSnapshot | null): PairKey | null {
  return snapshot?.tokens
    ? { generation: snapshot.generation, accessToken: snapshot.tokens.accessToken }
    : null
}

function sameKey(a: PairKey | null, b: PairKey | null): boolean {
  return a != null && b != null && a.generation === b.generation && a.accessToken === b.accessToken
}

/** `a` e `b` são o mesmo par guardado (`generation` E access token)? */
function isSamePair(a: SessionSnapshot, b: SessionSnapshot): boolean {
  return sameKey(keyOf(a), keyOf(b))
}

/**
 * A última palavra do servidor sobre o par guardado, para o `noRenew`: um 401
 * de sessão o marca como recusado (o poll deixa de sair para a rede com ele);
 * qualquer resposta abaixo de 500 que não seja 401 de sessão o aceita de novo
 * (um 401 passageiro, de proxy, não pausa além da próxima requisição que der
 * certo). Quem decide é a ORDEM DE ENVIO (`sendSeq`), não a de chegada: uma
 * resposta lenta não desfaz o veredito de um envio mais novo. Não se olha o
 * `exp` local: com o relógio atrasado, um par já recusado pareceria válido.
 * O par é conferido pela `generation` E pelo access token (sem
 * `navigator.locks`, duas abas podem gravar com a mesma `generation`), e
 * nenhum refresh token fica nesta memória.
 */
let sendSeq = 0
let pairVerdict: {
  key: PairKey
  seq: number
  refused: boolean
  code?: string
  serverMessage?: string
} | null = null

function recordRefusal(key: PairKey, seq: number, responseBody: unknown): void {
  if (sameKey(pairVerdict?.key ?? null, key) && pairVerdict!.seq > seq) return
  const { code, serverMessage } = readApiErrorBody(responseBody)
  pairVerdict = { key, seq, refused: true, code, serverMessage }
}

/** Uma resposta que não é 401 de sessão: o servidor aceitou o par. */
function recordAcceptance(key: PairKey, seq: number): void {
  const current = pairVerdict
  if (current && sameKey(current.key, key) && current.seq > seq) return
  if (current && !sameKey(current.key, key) && !sameKey(keyOf(readSession()), key)) return
  pairVerdict = { key, seq, refused: false }
}

function isRefusedPair(snapshot: SessionSnapshot): boolean {
  return pairVerdict?.refused === true && sameKey(pairVerdict.key, keyOf(snapshot))
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const {
    op,
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipHealthNotification = false,
    skipAuth = false,
    skipRefresh = false,
    noRenew = false,
    authRetries = 0,
    blob = false,
    onResponseHeaders,
    lock,
    signal: externalSignal,
    headers: customHeaders,
    ...requestOptions
  } = options

  // `noRenew` sem sessão para mandar não sai para a rede (decisão D: sem
  // requisições à toa com a sessão finalizada): sem par guardado, ou com o
  // par que já tomou 401 (qualquer gravação do par o libera).
  const noRenewActive = noRenew && !skipRefresh
  // O par com que ESTA requisição sai (a pergunta depois é `isStillMine`).
  const sent = !skipAuth ? readSession() : null
  if (noRenewActive && sent) {
    if (!sent.tokens) throw new SessionGoneError()
    if (isRefusedPair(sent)) {
      throw httpError(op, 401, {
        technicalMessage: 'par já recusado com 401; noRenew não sai para a rede',
        responseBody: {
          statusCode: 401,
          code: pairVerdict?.code,
          message: pairVerdict?.serverMessage,
        },
      })
    }
  }
  const seq = ++sendSeq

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

  const tokens = sent?.tokens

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

    const responseBody = await parseResponseBody(response, op, blob)

    // `noRenew` (PP-24, decisão D): um 401 de sessão que não é revogação
    // nunca chega ao `/auth/refresh` nem limpa o par. Outro caminho gravou um
    // par durante o voo: refaz com o vigente, se for da mesma conta
    // (`currentOf` lança se sumiu ou é de outra), até o teto de 2. Senão, o
    // 401 volta como veio, e o par que o tomou fica marcado (`pairVerdict`).
    const sessionRefused =
      response.status === 401 && sent?.tokens != null && isSessionUnauthorized(responseBody)
    const revoked = sessionRefused && isSessionRevokedBody(responseBody)
    // Qualquer resposta abaixo de 500 que não é 401 de sessão mostra que o
    // servidor aceitou o par: desfaz a pausa do `noRenew` marcada por um
    // envio ANTERIOR (um 401 passageiro, de proxy). 5xx não diz nada.
    const sentKey = keyOf(sent)
    if (sentKey && !sessionRefused && response.status < 500) recordAcceptance(sentKey, seq)
    if (noRenewActive && sessionRefused && !revoked && sent?.tokens) {
      // Mesmo par: `generation` E access token (duas abas sem
      // `navigator.locks` podem gravar um par novo com a mesma `generation`).
      if (isSamePair(sent, readSession())) {
        recordRefusal(
          { generation: sent.generation, accessToken: sent.tokens.accessToken },
          seq,
          responseBody,
        )
      } else if (authRetries < 2) {
        // Só a porta de conta: lança se o par sumiu ou é de outra.
        currentOf(sent)
        return await apiRequest<T>(path, { ...options, authRetries: authRetries + 1 })
      }
    }

    // Sem token no envio, não há sessão a renovar: o 401 vai como veio (com o
    // `code` do servidor), sem limpar nada.
    if (sessionRefused && sent?.tokens && !skipRefresh && (!noRenewActive || revoked)) {
      if (authRetries > 0 || revoked) {
        // Recusado de novo com o par renovado — ou recusado com
        // `SESSION_REVOKED`, que encerra já, sem `/auth/refresh` (PP-295).
        // Ainda é o par guardado (conferido sob a trava): a sessão acabou.
        // Outro escritor gravou um par novo enquanto isso (a própria troca de
        // senha, o login de outra aba): refaz com ele se for da mesma conta
        // (`currentOf` lança se o par sumiu ou é de outra), até o teto de 2
        // repetições — esgotado, a sessão acaba se o par ainda for o deste envio.
        const reason = revoked ? 'session_revoked' : 'expired'
        const ended = await expireIfStillMine(sent, { lock, reason })
        if (ended) report(END_REASON_OUTCOME[reason])
        if (ended || authRetries >= 2) {
          throw httpError(op, 401, {
            technicalMessage: revoked
              ? 'sessão revogada pelo servidor'
              : 'sessão expirada depois de esgotar as tentativas de renovação',
            responseBody,
          })
        }
        // Par limpo com `session_revoked` enquanto esta esperava a trava: foi
        // a recusa de uma requisição irmã (já anunciou) ou de outra aba (o
        // provider segue pelo evento `storage`) — sem um segundo aviso.
        currentOf(sent, {
          announce: !(revoked && readEndReason() === 'session_revoked'),
        })
        return await apiRequest<T>(path, { ...options, authRetries: authRetries + 1 })
      }
      await refreshAccessToken(sent, lock)
      // Repete com o par vigente (o renovado, ou o que outro caminho gravou).
      return await apiRequest<T>(path, { ...options, authRetries: 1 })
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
        // Só repassa `code` quando é mesmo string — um corpo fora do
        // contrato (`{ code: 42 }`) não pode virar código de domínio; sem
        // isto, o construtor nunca chegava a tentar o fallback validado
        // (`readApiErrorBody`), porque um `options.code` explícito (mesmo
        // inválido) sempre vence.
        code: typeof parsed?.code === 'string' ? parsed.code : undefined,
        responseBody,
        retryAfterSeconds: parseRetryAfter(response.headers.get('retry-after')),
      })

      if (!skipHealthNotification && shouldNotifyHealth(error)) {
        reportApiUnavailable()
      }

      if (!skipAuth && error.isNoActiveMembership) {
        report(AUTH_NO_ACTIVE_MEMBERSHIP_EVENT)
      }

      throw error
    }

    onResponseHeaders?.(response.headers)

    return responseBody as T
  } catch (error) {
    if (error instanceof ApiError || error instanceof SessionGoneError) throw error

    // Aqui o `fetch` rejeitou sem resposta nenhuma — ou o nosso abort disparou.
    const normalized = timedOut ? timeoutError(op, timeoutMs) : networkError(op, error)

    if (!skipHealthNotification) reportApiUnavailable()

    throw normalized
  } finally {
    window.clearTimeout(timeoutId)
  }
}

export interface DownloadFileOptions {
  op?: ApiOperation
  /** Padrão `DOWNLOAD_TIMEOUT_MS`, não o `DEFAULT_TIMEOUT_MS` das leituras JSON. */
  timeoutMs?: number
  skipHealthNotification?: boolean
  /**
   * Usa o nome do `Content-Disposition` da resposta no lugar de `filename`,
   * quando o navegador entrega o header (cross-origin só com
   * `Access-Control-Expose-Headers`). Sem o header, vale o `filename` passado.
   */
  filenameFromResponse?: boolean
}

/**
 * Teto de um download gerado no servidor. Os exports (extrato detalhado, conta do
 * parceiro) montam o arquivo do recorte INTEIRO — até ~20 mil linhas — antes de
 * responder, e 15s (`DEFAULT_TIMEOUT_MS`) abortava o pedido no cliente enquanto o
 * servidor continuava gerando: o operador via um erro genérico e clicava de novo,
 * dobrando a carga.
 */
export const DOWNLOAD_TIMEOUT_MS = 120_000

/**
 * Um download de arquivo (PDF, planilha) autenticado. Passa por `apiRequest`
 * com `blob: true`, então herda a MESMA renovação de token, timeout e aviso de
 * `NO_ACTIVE_MEMBERSHIP` de qualquer outra chamada — e um erro chega como
 * `ApiError` com `status`/`code`, para a tela traduzir com `describeApiError`.
 */
export async function downloadFile(
  path: string,
  accept: string,
  filename: string,
  options: DownloadFileOptions = {},
): Promise<void> {
  const { filenameFromResponse = false, ...requestOptions } = options
  let serverFilename: string | undefined
  const blob = await apiRequest<unknown>(path, {
    ...requestOptions,
    timeoutMs: requestOptions.timeoutMs ?? DOWNLOAD_TIMEOUT_MS,
    blob: true,
    headers: { Accept: accept },
    ...(filenameFromResponse && {
      onResponseHeaders: (headers: Headers) => {
        serverFilename = parseContentDispositionFilename(headers.get('content-disposition'))
      },
    }),
  })
  // 204 (ou corpo que não é arquivo) não tem o que baixar.
  if (!(blob instanceof Blob)) {
    throw new ApiError({ message: 'A API não devolveu um arquivo', status: 204 })
  }

  downloadBlob(blob, serverFilename ?? filename)
}
