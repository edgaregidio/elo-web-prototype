import type { AppErrorKind } from './ErrorKind';
import type { ApiOperation } from './operations';

interface AppErrorOptions {
  kind: AppErrorKind;
  /** Texto já seguro para exibição — nunca texto técnico cru. Vira `message`. */
  message: string;
  status?: number;
  code?: string;
  operation?: ApiOperation;
  /** Detalhe técnico para log/diagnóstico — nunca renderizado na interface. */
  details?: unknown;
  cause?: unknown;
}

/**
 * Envelope único sobre qualquer falha de chamada de API, construído por
 * `normalizeError()`. Não substitui a hierarquia `VoucherApiError` — é uma
 * view sobre ela (ou sobre um erro desconhecido), pensada para ser o
 * contrato que hooks/telas/mutations consomem, nos dois clientes.
 *
 * `message` SHALL sempre ser seguro para exibição — `normalizeError` é o
 * único lugar que decide o que entra aqui; texto técnico só vai para
 * `details`/`cause`.
 */
export class AppError extends Error {
  readonly kind: AppErrorKind;
  readonly status?: number;
  readonly code?: string;
  readonly operation?: ApiOperation;
  readonly details?: unknown;

  constructor(options: AppErrorOptions) {
    super(options.message);
    this.name = 'AppError';
    this.kind = options.kind;
    this.status = options.status;
    this.code = options.code;
    this.operation = options.operation;
    this.details = options.details;
    if (options.cause !== undefined) this.cause = options.cause;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/**
 * Contrato único de apresentação global de erro (ver `error-presentation`
 * capability). Um call site que não chama `present` está, por construção,
 * tratando o erro localmente ou silenciosamente — não existe campo em
 * `AppError` para marcar isso, é decisão de quem captura o erro.
 */
export interface ErrorPresenter {
  present(error: AppError, context?: { title?: string }): void;
}
