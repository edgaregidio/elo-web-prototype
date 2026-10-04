import { parseJwt } from './token-storage'

/**
 * Época da sessão NESTA aba: muda a cada sessão aberta ou encerrada pelo
 * AuthProvider (login, troca obrigatória concluída, logout, fim de sessão),
 * nunca numa renovação de tokens. Uma resposta que chega depois de a época
 * mudar pertence a uma sessão que já não existe — mesmo que haja tokens no
 * storage (logout seguido de outro login durante a requisição).
 */
let epoch = 0

export function currentSessionEpoch(): number {
  return epoch
}

export function bumpSessionEpoch(): void {
  epoch += 1
}

/**
 * Dono de um access token (`sub`). Entre abas o storage é compartilhado e a
 * época não: outra aba que entrou com OUTRA conta troca o dono dos tokens.
 */
export function tokenSubject(accessToken: string | undefined): string | null {
  if (!accessToken) return null
  const sub = parseJwt(accessToken)?.sub
  return typeof sub === 'string' && sub.length > 0 ? sub : null
}
