import type { QueryClient } from '@tanstack/react-query'
import { ApiError } from '../../lib/api/api-error'
import { queryKeys } from '../../lib/query/query-keys'

/**
 * Sobrescreve o 409 genérico de cada página quando a API manda o código
 * (PP-240): `byCode` vence `byStatus` em `describeApiError`.
 */
export const USER_WRITE_CODE_MESSAGES = {
  USER_VERSION_CONFLICT:
    'Este usuário foi alterado por outra pessoa enquanto você editava. A tela foi atualizada — revise os dados antes de salvar de novo.',
} as const

/**
 * PP-240: ao receber o 409 de versão, busca a conta de novo — sem isto, a
 * hidratação da página nunca vê a `version` atual, e o próximo
 * salvamento repete o mesmo 409 em loop. Não limpa o que o operador
 * digitou; quem reage à versão nova é o próprio efeito de hidratação de
 * cada página.
 *
 * Devolve `true` quando o erro era mesmo o conflito de versão, para quem
 * chama decidir se segue com outro tratamento (`describeApiError`,
 * notificação) depois.
 */
export function handleUserVersionConflict(
  queryClient: QueryClient,
  userId: string,
  error: unknown,
): boolean {
  if (!(error instanceof ApiError) || error.code !== 'USER_VERSION_CONFLICT') return false
  void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId) })
  return true
}

/**
 * Aviso de colisão (PP-240): um campo editado aqui também mudou no servidor
 * (`collidesWithServer`). A tela mantém a versão antiga, então o próximo
 * salvamento é recusado com 409 em vez de sobrescrever o outro administrador.
 */
export const USER_VERSION_COLLISION_WARNING = {
  title: 'Dados alterados por outra pessoa',
  body: 'Outro administrador alterou campos que você também editou. Revise antes de salvar — tentar salvar agora será recusado.',
} as const
