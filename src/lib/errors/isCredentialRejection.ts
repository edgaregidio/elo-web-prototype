import { ApiError } from '../api/api-error'

/**
 * O erro é "a senha que você digitou está errada"?
 *
 * A discriminação é estrutural, não heurística: `auth.login` roda com
 * `skipAuth`, sem token e sem retry de refresh. Um 401 nela só pode ter vindo
 * do servidor recusando a credencial — nunca de uma sessão que expirou.
 */
export function isCredentialRejection(error: unknown): boolean {
  return error instanceof ApiError && error.op === 'auth.login' && error.status === 401
}
