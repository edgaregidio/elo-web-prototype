export interface ApiErrorOptions {
  message: string
  status?: number
  code?: string
  cause?: unknown
  responseBody?: unknown
}

/** O código estável de `ApiErrorDto` (`{ code, message }`), quando o corpo o traz. */
function readCodeFromBody(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const code = (body as { code?: unknown }).code
  return typeof code === 'string' ? code : undefined
}

export class ApiError extends Error {
  readonly status?: number
  readonly code?: string
  readonly responseBody?: unknown

  constructor(options: ApiErrorOptions) {
    super(options.message, {
      cause: options.cause,
    })

    this.name = 'ApiError'
    this.status = options.status
    // A API sempre manda `{ code, message }` nos erros de domínio; ler o code
    // daqui é o que permite às telas ramificarem por `err.code` em vez de
    // vasculhar `responseBody` a cada uso.
    this.code = options.code ?? readCodeFromBody(options.responseBody)
    this.responseBody = options.responseBody
  }

  get isNetworkError(): boolean {
    return this.status === undefined
  }

  get isServerError(): boolean {
    return this.status !== undefined && this.status >= 500
  }

  get isUnauthorized(): boolean {
    return this.status === 401
  }

  get isForbidden(): boolean {
    return this.status === 403
  }

  /**
   * Conta central sem vínculo ativo (e sem `pagana: true`): a API responde
   * isto em TODA rota fora de `/auth/*`. Não é um erro da tela que chamou — é
   * um estado da sessão, e quem trata é o AuthProvider.
   */
  get isNoActiveMembership(): boolean {
    return this.status === 403 && this.code === 'NO_ACTIVE_MEMBERSHIP'
  }
}
