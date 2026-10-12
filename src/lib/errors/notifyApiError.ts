import { notify } from '../../components/@core/CustomToast'
import { ApiError } from '../api/api-error'
import { getErrorMessage } from './getErrorMessage'
import { normalizeError } from './normalizeError'

/**
 * O erro já foi comunicado pelo aviso global de sistema indisponível?
 *
 * `api-client.ts` chama `reportApiUnavailable()` para falha de conectividade e
 * para 5xx, e isso levanta o `SystemUnavailable` na tela inteira. Um toast em
 * cima disso conta a mesma coisa duas vezes, com palavras diferentes.
 */
export function isReportedGlobally(error: unknown): boolean {
  return error instanceof ApiError && (error.isNetworkError || error.isServerError)
}

/**
 * A forma padrão de uma borda reportar falha de chamada de API.
 *
 * Faz duas coisas que toda borda fazia à mão, cada uma de um jeito: pega o
 * texto PT-BR do catálogo, e cala a boca quando o aviso global já está
 * cobrindo o caso. Ver `design.md` — a spec de `error-messaging` exige as duas.
 */
export function notifyApiError(title: string, error: unknown): void {
  if (isReportedGlobally(error)) return

  notify.error(title, getErrorMessage(normalizeError(error)))
}
