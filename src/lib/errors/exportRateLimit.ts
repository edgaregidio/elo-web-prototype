import { ApiError } from '../api/api-error'

/**
 * O 429 das exportações (PDF e planilha), sem o tempo de espera.
 *
 * É a frase do dicionário (`operationMessages.ts`) e o que a tela mostra quando
 * a resposta não diz quanto esperar. A API limita os pedidos de export por
 * usuário (`RATE_LIMIT_BUCKETS.export`); a mensagem genérica de falha no
 * download deixava o operador clicando de novo, o que só renova a recusa.
 */
export const EXPORT_RATE_LIMITED =
  'Muitos downloads em sequência. Aguarde alguns minutos e tente de novo.'

/**
 * "45 segundos", "1 minuto", "4 minutos".
 *
 * Minutos arredondados PARA CIMA: dizer "4 minutos" para 241s faria o operador
 * voltar um segundo cedo e ser recusado de novo.
 */
export function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} segundo${seconds === 1 ? '' : 's'}`
  const minutes = Math.ceil(seconds / 60)
  return `${minutes} minuto${minutes === 1 ? '' : 's'}`
}

/**
 * A frase do 429 de um export, com o tempo de espera que a API devolveu no
 * `Retry-After` — ou a frase sem tempo quando ele não veio.
 */
export function describeExportRateLimit(err: unknown): string {
  const seconds = err instanceof ApiError ? err.retryAfterSeconds : undefined
  if (seconds === undefined) return EXPORT_RATE_LIMITED
  return `Muitos downloads em sequência. Aguarde ${formatWait(seconds)} e tente de novo.`
}
