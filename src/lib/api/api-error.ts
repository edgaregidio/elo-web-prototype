export interface ApiErrorOptions {
  message: string
  status?: number
  code?: string
  serverMessage?: string
  cause?: unknown
  responseBody?: unknown
}

/**
 * Lê `code` e `message` de um corpo de erro, aceitando as duas formas que o
 * voucher-api produz: o `ApiErrorDto` (`{ code, message }`) e o corpo padrão
 * do Nest (`{ statusCode, message, error }`, onde o ValidationPipe manda
 * `message` como lista). Qualquer coisa fora disso vira `undefined` — nunca
 * um `code` inventado a partir de um corpo que não segue o contrato.
 */
export function readApiErrorBody(body: unknown): {
  code?: string
  serverMessage?: string
} {
  if (typeof body !== 'object' || body === null) return {}

  const { code, message } = body as { code?: unknown; message?: unknown }

  const serverMessage =
    typeof message === 'string'
      ? message
      : Array.isArray(message) && message.every((item) => typeof item === 'string')
        ? message.join('; ')
        : undefined

  return {
    code: typeof code === 'string' ? code : undefined,
    serverMessage,
  }
}

/** Códigos de domínio da autenticação que o front trata pelo nome — um lugar só. */
export const AUTH_ERROR_CODES = {
  CURRENT_PASSWORD_INVALID: 'CURRENT_PASSWORD_INVALID',
  TEMPORARY_PASSWORD_EXPIRED: 'TEMPORARY_PASSWORD_EXPIRED',
  PASSWORD_RESET_TOKEN_INVALID: 'PASSWORD_RESET_TOKEN_INVALID',
  PASSWORD_UNCHANGED: 'PASSWORD_UNCHANGED',
  PASSWORD_CONFIRMATION_MISMATCH: 'PASSWORD_CONFIRMATION_MISMATCH',
  NO_ACTIVE_MEMBERSHIP: 'NO_ACTIVE_MEMBERSHIP',
} as const

export class ApiError extends Error {
  readonly status?: number
  /**
   * O código estável do `ApiErrorDto` do voucher-api (`{ code, message }`).
   * É NELE que a UI ramifica para escolher a mensagem — nunca em `message`,
   * que o backend pode reescrever a qualquer momento. Ausente num erro sem
   * código (404, 403 comum, corpo padrão do Nest) e num erro de rede.
   */
  readonly code?: string
  /**
   * A `message` que o backend mandou no corpo, verbatim. Diferente de
   * `Error.message`, que é a frase interna do client ("A API respondeu com
   * status 422") e NÃO serve para exibir ao operador — foi mostrá-la como
   * descrição de toast que produziu as telas dizendo só o status HTTP.
   */
  readonly serverMessage?: string
  readonly responseBody?: unknown

  constructor(options: ApiErrorOptions) {
    super(options.message, {
      cause: options.cause,
    })

    // A API sempre manda `{ code, message }` nos erros de domínio; ler daqui
    // é o que permite às telas ramificarem por `err.code` em vez de
    // vasculhar `responseBody` a cada uso.
    const fromBody = readApiErrorBody(options.responseBody)

    this.name = 'ApiError'
    this.status = options.status
    this.code = options.code ?? fromBody.code
    this.serverMessage = options.serverMessage ?? fromBody.serverMessage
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
    return this.status === 403 && this.code === AUTH_ERROR_CODES.NO_ACTIVE_MEMBERSHIP
  }

  /** Senha CERTA, mas era temporária e venceu (PP-42). */
  get isTemporaryPasswordExpired(): boolean {
    return this.status === 401 && this.code === AUTH_ERROR_CODES.TEMPORARY_PASSWORD_EXPIRED
  }

  /** Senha atual errada numa troca (422 na API atual; 401 em versões anteriores). */
  get isCurrentPasswordInvalid(): boolean {
    return this.code === AUTH_ERROR_CODES.CURRENT_PASSWORD_INVALID
  }

  /** Link de redefinição inexistente, usado, expirado ou de conta desativada (PP-40). */
  get isPasswordResetTokenInvalid(): boolean {
    return this.code === AUTH_ERROR_CODES.PASSWORD_RESET_TOKEN_INVALID
  }
}

/**
 * A falha não diz se o servidor aplicou o pedido: rede/timeout (sem status)
 * ou 5xx. A mesma regra do aviso global de "API fora do ar".
 */
export function isNoReliableAnswer(error: unknown): boolean {
  // Um erro que não é ApiError é bug de cliente, não falta de resposta.
  return error instanceof ApiError && (error.isNetworkError || error.isServerError)
}

/**
 * Uma ESCRITA que falhou assim pode ter sido aplicada no servidor: sem
 * resposta confiável (`isNoReliableAnswer`) ou falha que nem chegou a ser
 * resposta HTTP. Quem chama trata antes o fim de sessão (`isSessionEndError`),
 * que também não é `ApiError` e nunca é "desfecho desconhecido".
 */
export function isWriteOutcomeUnknown(error: unknown): boolean {
  return !(error instanceof ApiError) || isNoReliableAnswer(error)
}
