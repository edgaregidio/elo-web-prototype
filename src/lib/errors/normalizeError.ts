import { AppError } from './AppError'
import { ApiError } from '../api/api-error'
import { kindFromStatus } from './statusMapper'
import { GENERIC_MESSAGE } from './sharedMessages'

/**
 * Único ponto de conversão de "o que quer que tenha sido lançado" para
 * `AppError`. Não é chamado dentro de `api-client.ts` — entra na borda de
 * consumo (mutation/query/componente), depois que `api-client.ts` já
 * lançou o que sempre lançou. Ver `design.md`, Decisão D1.
 *
 * Diferente da versão do App: aqui `ApiError` já É a base de toda a
 * hierarquia (`NetworkError`/`TimeoutError`/`UnreadableResponseError`/
 * `UploadError` estendem `ApiError` diretamente, não um tipo abstrato à
 * parte) — `status`/`code`/`op` já existem no tipo base, sem narrowing.
 *
 * `message` nasce sempre seguro: para um erro conhecido, é
 * `ApiError.userMessage` (já resolvido pela cadeia existente); para
 * qualquer outra coisa, é a mensagem genérica. Nenhum texto técnico passa
 * por aqui além de `details`/`cause`.
 */
export function normalizeError(error: unknown): AppError {
  if (error instanceof AppError) return error

  if (error instanceof ApiError) {
    return new AppError({
      // `UploadError` nunca tem `status` (PUT direto pro storage), e
      // `kindFromStatus(undefined)` devolve `NETWORK` — o que faria um upload
      // falho acionar o mesmo título/retry de falha de conexão, contrariando
      // `ApiError.isNetworkError`, que exclui `upload` de propósito (storage é
      // outro serviço). `UNKNOWN` é o kind existente mais correto; não há
      // classificação de negócio própria para isso (ver nota em `statusMapper.ts`).
      kind: error.kind === 'upload' ? 'UNKNOWN' : kindFromStatus(error.status),
      message: error.userMessage,
      status: error.status,
      code: error.code,
      operation: error.op,
      details: error.technicalMessage,
      cause: error.cause,
    })
  }

  return new AppError({
    kind: 'UNKNOWN',
    message: GENERIC_MESSAGE,
    details: error instanceof Error ? error.message : String(error),
    cause: error,
  })
}
