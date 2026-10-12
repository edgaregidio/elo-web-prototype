import { ApiError } from '../api/api-error'
import { GENERIC_MESSAGE } from './sharedMessages'

/**
 * O que uma borda de exibição chama. Sempre devolve texto PT-BR exibível.
 *
 * Para um erro desta hierarquia, é o texto que o cliente já resolveu no
 * nascimento do erro. Para qualquer outra coisa — um bug da app, uma exceção de
 * biblioteca, um `throw` de string — devolve o genérico, porque o critério de
 * aceite não distingue as duas: nada técnico chega à tela.
 *
 * Existe para que uma borda nunca precise escrever
 * `err.message || `Erro ${err.status}: ...``. Esse padrão é justamente o que
 * produziu os vazamentos que esta change corrigiu.
 */
export function userMessageOf(error: unknown): string {
  return error instanceof ApiError ? error.userMessage : GENERIC_MESSAGE
}
