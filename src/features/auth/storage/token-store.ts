import type { AuthTokens } from '../types/auth.types'
import { getUserFromToken } from './token-storage'

const ACCESS_TOKEN_KEY = 'pagana_access_token'
const REFRESH_TOKEN_KEY = 'pagana_refresh_token'
const GENERATION_KEY = 'pagana_auth_generation'
const LOCK_NAME = 'pagana-auth-refresh'

/**
 * O par guardado num instante, com a `generation` (contador persistido no
 * localStorage, que sobe a CADA gravação ou limpeza, em qualquer aba) e o
 * `owner` (o `sub` do access token).
 */
export interface SessionSnapshot {
  tokens: AuthTokens | null
  generation: number
  owner: string | null
}

function readGeneration(): number {
  return Number(localStorage.getItem(GENERATION_KEY)) || 0
}

function bumpGeneration(): void {
  localStorage.setItem(GENERATION_KEY, String(readGeneration() + 1))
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
    owner: tokens ? (getUserFromToken(tokens.accessToken)?.id ?? null) : null,
  }
}

export function getTokens(): AuthTokens | null {
  return readSession().tokens
}

export function saveTokens(tokens: AuthTokens): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken)
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken)
  bumpGeneration()
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  bumpGeneration()
}

/**
 * O par deste snapshot ainda é o guardado? Nenhuma gravação nem limpeza
 * (refresh, troca de senha, login, logout — nesta aba ou em outra) desde então.
 */
export function isStillMine(snapshot: SessionSnapshot): boolean {
  return readGeneration() === snapshot.generation
}

/**
 * O par guardado agora é da mesma conta do snapshot (talvez renovado)? Um
 * snapshot de dono ilegível (token sem `sub`) não tem com que comparar.
 */
export function isSameOwner(snapshot: SessionSnapshot): boolean {
  const now = readSession()
  return now.tokens !== null && (snapshot.owner === null || now.owner === snapshot.owner)
}

let localQueue: Promise<unknown> = Promise.resolve()

/**
 * Trava de credencial, entre abas: o `/auth/refresh` e a troca de senha rodam
 * um de cada vez no navegador inteiro (Web Locks). Sem `navigator.locks`
 * (navegador antigo), a trava é só desta aba. Não é reentrante: quem a segura
 * não pode pedir um refresh lá dentro.
 */
export function withAuthLock<T>(run: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(LOCK_NAME, run) as Promise<T>
  }
  const result = localQueue.then(run, run)
  localQueue = result.catch(() => undefined)
  return result
}
