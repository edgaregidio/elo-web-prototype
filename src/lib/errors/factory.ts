import type { ApiOperation } from './operations'
import { resolveUserMessage } from './resolveUserMessage'
import {
  ApiError,
  NetworkError,
  TimeoutError,
  UnreadableResponseError,
  UploadError,
} from '../api/api-error'
import { CLIENT_CODE_MESSAGES } from './sharedMessages'

/**
 * O único lugar que constrói erro de chamada de API.
 *
 * Concentrar aqui é o que garante o híbrido da Decisão 3: a mensagem PT-BR é
 * resolvida no nascimento do erro, então quem só faz `throw` já entrega algo
 * exibível, e não existe caminho em que alguém esqueça de traduzir. A borda
 * ainda pode sobrescrever depois, quando tiver contexto que o cliente não tem.
 */

export function httpError(
  op: ApiOperation | undefined,
  status: number,
  details: {
    technicalMessage: string
    code?: string
    responseBody?: unknown
    retryAfterSeconds?: number
  },
): ApiError {
  return new ApiError({
    op,
    status,
    code: details.code,
    responseBody: details.responseBody,
    retryAfterSeconds: details.retryAfterSeconds,
    technicalMessage: details.technicalMessage,
    userMessage: resolveUserMessage({ op, status, code: details.code }),
  })
}

export function networkError(op: ApiOperation | undefined, cause: unknown): NetworkError {
  return new NetworkError({
    op,
    cause,
    technicalMessage: describeCause(cause, 'falha de rede'),
    userMessage: CLIENT_CODE_MESSAGES.NETWORK_UNAVAILABLE,
  })
}

export function timeoutError(op: ApiOperation | undefined, timeoutMs: number): TimeoutError {
  return new TimeoutError({
    op,
    technicalMessage: `requisição abortada após ${timeoutMs}ms`,
    userMessage: CLIENT_CODE_MESSAGES.REQUEST_TIMEOUT,
  })
}

export function unreadableResponseError(
  op: ApiOperation | undefined,
  details: { technicalMessage: string; status?: number; cause?: unknown; responseBody?: unknown },
): UnreadableResponseError {
  return new UnreadableResponseError({
    op,
    status: details.status,
    cause: details.cause,
    responseBody: details.responseBody,
    technicalMessage: details.technicalMessage,
    userMessage: CLIENT_CODE_MESSAGES.UNREADABLE_RESPONSE,
  })
}

export function uploadError(
  op: ApiOperation,
  details: { technicalMessage: string; status?: number; cause?: unknown },
): UploadError {
  return new UploadError({
    op,
    status: details.status,
    cause: details.cause,
    technicalMessage: details.technicalMessage,
    userMessage: CLIENT_CODE_MESSAGES.UPLOAD_FAILED,
  })
}

function describeCause(cause: unknown, fallback: string): string {
  if (cause instanceof Error) return `${cause.name}: ${cause.message}`
  return fallback
}
