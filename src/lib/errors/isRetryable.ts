import { AppError } from './AppError'

/**
 * Um erro é elegível a nova tentativa automática (`transient-error-retry`
 * capability)? Só conectividade e falha de servidor.
 *
 * `UNKNOWN` sem `status` também é retryable — reproduz o comportamento que
 * `shouldRetryRequest` já tinha antes desta change (`!(error instanceof
 * ApiError) → retry`): uma exceção que não veio de resposta HTTP nenhuma é
 * tratada como possivelmente transitória. Já `UNKNOWN` COM `status` (ex.:
 * `405`, que não tem classificação de negócio própria) é uma resposta HTTP
 * real e cai na mesma regra dos demais 4xx — não retenta.
 */
export function isRetryable(error: AppError): boolean {
  if (error.kind === 'NETWORK' || error.kind === 'SERVER') return true
  return error.kind === 'UNKNOWN' && error.status === undefined
}
