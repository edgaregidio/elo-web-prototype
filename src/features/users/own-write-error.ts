import type { QueryClient } from '@tanstack/react-query'
import { notify } from '../../components/@core/CustomToast'
import { SessionEndedError } from '../auth/password-rules'
import { isSessionEndError } from '../../lib/api/api-client'
import { isWriteOutcomeUnknown } from '../../lib/api/api-error'
import { queryKeys } from '../../lib/query/query-keys'

/** Escrita da própria conta sem resposta confiável, com a sessão de pé. */
export const OWN_WRITE_UNCONFIRMED = 'Não foi possível confirmar a alteração; confira o usuário.'

/**
 * O tratamento comum de uma falha de escrita de usuário nas telas de edição
 * (`UserCreatePage`, `GavUserPage`, PP-203). Devolve se a falha foi tratada;
 * `false` = a tela mostra o erro de sempre.
 * - Fim de sessão (`SessionEndedError` ou o 401 já anunciado): silêncio — o
 *   login já diz por quê.
 * - Resposta perdida na PRÓPRIA conta (rede, timeout, 5xx, 2xx ilegível), com
 *   a sessão de pé (o provider perguntou): a alteração pode ter valido ou
 *   não. Avisa e relê o detalhe e as listas, sem esperar e sem sobrescrever o
 *   formulário — o rebase da tela aplica o estado real quando a releitura
 *   chegar.
 */
export function handleOwnWriteError(
  error: unknown,
  {
    isSelf,
    userId,
    queryClient,
    title,
  }: { isSelf: boolean; userId: string; queryClient: QueryClient; title: string },
): boolean {
  if (error instanceof SessionEndedError || isSessionEndError(error)) return true
  if (!isSelf || !isWriteOutcomeUnknown(error)) return false
  notify.error(title, OWN_WRITE_UNCONFIRMED)
  void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId) })
  void queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
  return true
}
