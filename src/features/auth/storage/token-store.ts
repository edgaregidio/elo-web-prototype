import { clearStoredListStates } from '../../../lib/list-state-storage'
import type { AuthTokens } from '../types/auth.types'
import { getUserFromToken } from './token-storage'
import { sessionEndNoticeFor, type SessionEndNoticeText } from '../session-end-notices'

const ACCESS_TOKEN_KEY = 'pagana_access_token'
const REFRESH_TOKEN_KEY = 'pagana_refresh_token'
const GENERATION_KEY = 'pagana_auth_generation'
const END_REASON_KEY = 'pagana_auth_end_reason'
const LOCK_NAME = 'pagana-auth-refresh'

/**
 * O par guardado num instante, com a `generation` (contador persistido no
 * localStorage, que sobe a CADA gravação ou limpeza, em qualquer aba) e o
 * `owner` (o `sub` do access token; `null` se ilegível).
 */
export interface SessionSnapshot {
  tokens: AuthTokens | null
  generation: number
  owner: string | null
}

/**
 * Por que o par foi limpo — lido pelas outras abas e pela restauração.
 * `password_changed`: a troca voluntária foi aceita, mas o par devolvido não
 * serve (a troca revogou o antigo) — "a senha já foi alterada", não "expirou".
 * `access_changed` / `deactivated`: o próprio usuário fez uma escrita sobre a
 * sua conta que a API faz revogar a sessão (PP-180) — "seus acessos mudaram"
 * ou "sua conta foi desativada", não "expirou". `access_may_have_changed`:
 * a resposta dessa escrita se perdeu e a sessão caiu — ela pode ter valido.
 * `email_changed` (PP-250): a confirmação de uma troca de e-mail pendente
 * mudou a credencial e a API encerrou a sessão — "entre com o e-mail novo".
 * `email_change_unconfirmed` (PP-250): havia uma troca pendente e a sessão
 * foi revogada, mas sem prova de que foi a confirmação (o `tokenVersion` sobe
 * também por acessos, vínculos, senha) — aviso neutro: "se você confirmou o
 * e-mail novo, entre com ele; se não, use o atual".
 */
const END_REASONS = [
  'expired',
  'logout',
  'password_changed',
  'access_changed',
  'deactivated',
  'access_may_have_changed',
  'email_changed',
  'email_change_unconfirmed',
  // PP-295: a sessão foi recusada pelo servidor com `SESSION_REVOKED` sem
  // contexto de escrita própria; aviso neutro, o código também sai da troca de senha.
  'session_revoked',
] as const
export type SessionEndReason = (typeof END_REASONS)[number]

/** Os motivos de uma escrita do próprio usuário que encerra a sessão dele. */
export type OwnSessionEndReason = Extract<
  SessionEndReason,
  'access_changed' | 'deactivated' | 'access_may_have_changed'
>

function readGeneration(): number {
  return Number(localStorage.getItem(GENERATION_KEY)) || 0
}

// O `owner` decodifica o JWT: guardado para o último token visto.
let ownerCache: { token: string; owner: string | null } | null = null
function ownerOf(accessToken: string): string | null {
  if (ownerCache?.token !== accessToken) {
    ownerCache = { token: accessToken, owner: getUserFromToken(accessToken)?.id ?? null }
  }
  return ownerCache.owner
}

/**
 * O token-store é a ÚNICA porta do par de tokens: nenhum outro módulo lê ou
 * grava as chaves do localStorage.
 */
export function readSession(): SessionSnapshot {
  const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY)
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
  const tokens = accessToken && refreshToken ? { accessToken, refreshToken } : null
  return {
    tokens,
    generation: readGeneration(),
    owner: tokens ? ownerOf(tokens.accessToken) : null,
  }
}

/** Motivo da última limpeza do par, se o storage estiver vazio por uma. */
export function readEndReason(): SessionEndReason | null {
  const reason = localStorage.getItem(END_REASON_KEY)
  return END_REASONS.find((known) => known === reason) ?? null
}

/**
 * Gravação e limpeza crus. O app só as chama pela trava (`AuthLock.save` /
 * `AuthLock.clear`); exportadas para os testes semearem o storage. Um teste de
 * arquitetura (`token-store.sole-writer.test.ts`) barra outro chamador.
 */
export function saveTokens(tokens: AuthTokens): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken)
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken)
  localStorage.removeItem(END_REASON_KEY)
  localStorage.setItem(GENERATION_KEY, String(readGeneration() + 1))
}

/** Um aviso de fim de sessão na fila do `/login`; `at` em epoch ms. */
export interface SessionEndNotice extends SessionEndNoticeText {
  at: number
}

/**
 * A fila de avisos fica no `sessionStorage`: é desta aba (o `/login` de outra
 * aba é avisado pelo evento `storage` do par, como sempre) e some ao fechá-la,
 * mas sobrevive a um reload enquanto o login não a mostrou.
 */
const NOTICES_KEY = 'pagana_session_end_notices'
export const MAX_SESSION_END_NOTICES = 3
/** Disparado nesta aba a cada aviso enfileirado: o `/login` aberto o mostra na hora. */
export const SESSION_END_NOTICES_EVENT = 'pagana:session-end-notices'

function isNotice(value: unknown): value is SessionEndNotice {
  const notice = value as Partial<SessionEndNotice> | null
  return (
    typeof notice?.title === 'string' &&
    typeof notice.message === 'string' &&
    typeof notice.at === 'number'
  )
}

function readNotices(): SessionEndNotice[] {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(NOTICES_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isNotice) : []
  } catch {
    return []
  }
}

function writeNotices(notices: SessionEndNotice[]): void {
  try {
    if (notices.length) sessionStorage.setItem(NOTICES_KEY, JSON.stringify(notices))
    else sessionStorage.removeItem(NOTICES_KEY)
  } catch {
    // Sem storage (modo privado, cota): o aviso se perde, o fim de sessão não.
  }
}

/**
 * Enfileira um aviso para o `/login`. O mesmo motivo (mesmo título e texto) já
 * na fila não entra de novo — diria o mesmo; cheia, sai o mais antigo.
 */
export function pushSessionEndNotice(notice: SessionEndNoticeText, at = Date.now()): void {
  const queue = readNotices()
  if (queue.some((n) => n.title === notice.title && n.message === notice.message)) return
  writeNotices(
    [...queue, { title: notice.title, message: notice.message, at }].slice(
      -MAX_SESSION_END_NOTICES,
    ),
  )
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_END_NOTICES_EVENT))
}

/** Tira e devolve todos os avisos da fila, do mais antigo ao mais novo. */
export function takeSessionEndNotices(): SessionEndNotice[] {
  const queue = readNotices()
  writeNotices([])
  return queue
}

export function clearTokens(reason: SessionEndReason = 'logout'): void {
  clearStoredListStates()
  // O aviso desta aba para o `/login` (o logout voluntário não deixa nenhum).
  // As outras abas seguem pelo evento `storage` abaixo, como antes.
  const notice = sessionEndNoticeFor(reason)
  if (notice) pushSessionEndNotice(notice)
  // Motivo e generation ANTES de remover o par: quem reage ao evento
  // `storage` da remoção já os encontra.
  localStorage.setItem(END_REASON_KEY, reason)
  localStorage.setItem(GENERATION_KEY, String(readGeneration() + 1))
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
}

/**
 * "Sair": limpa o par NA HORA, sem esperar a trava — é o que o usuário espera
 * ao clicar e recarregar. A única escrita fora da trava; uma troca ou um
 * refresh em voo confere `isStillMine` e não grava por cima.
 */
export function logoutNow(): void {
  clearTokens('logout')
}

/**
 * O par deste snapshot ainda é o guardado? Nenhuma gravação nem limpeza
 * (refresh, troca de senha, login, logout — nesta aba ou em outra) desde então.
 */
export function isStillMine(snapshot: SessionSnapshot): boolean {
  return readGeneration() === snapshot.generation
}

/**
 * O par guardado agora é da mesma conta do snapshot (talvez renovado)? Dono
 * desconhecido de qualquer lado é FALSO: nunca se entrega um par sem saber de
 * quem é.
 */
export function isSameOwner(snapshot: SessionSnapshot): boolean {
  const now = readSession()
  return now.tokens !== null && snapshot.owner !== null && now.owner === snapshot.owner
}

/**
 * A trava tomada, passada explicitamente a quem roda dentro dela (reentrância
 * por escopo: um refresh pedido por quem já a segura roda inline). `session` é
 * o par que o dono da trava conhece — o lido ao tomá-la, ou o que ele mesmo
 * gravou depois.
 */
export interface AuthLock {
  session: SessionSnapshot
  save: (tokens: AuthTokens) => void
  clear: (reason: SessionEndReason) => void
}

function createLock(): AuthLock {
  const lock: AuthLock = {
    session: readSession(),
    save: (tokens) => {
      saveTokens(tokens)
      lock.session = readSession()
    },
    clear: (reason) => {
      clearTokens(reason)
      lock.session = readSession()
    },
  }
  return lock
}

let localQueue: Promise<unknown> = Promise.resolve()

/**
 * Trava de credencial, entre abas: toda gravação ou limpeza do par (refresh,
 * troca de senha, login, logout) roda uma de cada vez no navegador inteiro
 * (Web Locks), o que serializa também o read-increment-write da
 * `generation`. Sem `navigator.locks` (navegador antigo), a trava é só desta
 * aba: duas abas podem gravar ao mesmo tempo e a `generation` perder um
 * incremento — risco aceito. `held`: a trava que o chamador já segura (roda
 * inline, sem esperar por si mesmo).
 *
 * Reentrância só por `held`, explícita: dentro da trava, toda requisição leva
 * o `lock`. Fazem rede aqui dentro:
 * - o `POST /auth/refresh` de `refreshAccessToken`;
 * - a troca voluntária (`changePasswordApi(input, lock)`);
 * - a escrita da própria conta (`writeOwnAccount`: `updateUser(..., lock)`) e
 *   a sondagem que vem depois dela — `GET /auth/me` com `skipRefresh` DE
 *   PROPÓSITO (um refresh pelo api-client anunciaria "expirou" na recusa) e,
 *   se der 401 sem prova de revogação, UM `refreshAccessToken` com a trava
 *   já segura e `quiet` (não limpa nem anuncia: quem rotula é a sondagem).
 * Um flag de módulo "trava tomada nesta aba" não serve: com `await`,
 * requisições concorrentes de fora da trava o veriam ligado e a furariam.
 */
export function withAuthLock<T>(run: (lock: AuthLock) => Promise<T>, held?: AuthLock): Promise<T> {
  if (held) return run(held)
  const start = () => run(createLock())
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(LOCK_NAME, start) as Promise<T>
  }
  const result = localQueue.then(start, start)
  localQueue = result.catch(() => undefined)
  return result
}
