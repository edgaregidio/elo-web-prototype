import type { ApiOperation } from '../errors/operations'

/**
 * Hierarquia de erros de chamada à Voucher API.
 *
 * O ponto de toda ela está numa linha só: `super(userMessage)`. `Error.message`
 * passa a ser o texto PT-BR que o usuário pode ler, e o texto técnico do
 * backend fica em `technicalMessage`. É o que torna o default seguro — as
 * bordas que renderizam `err.message` param de mostrar
 * "A API respondeu com status 422" sem que ninguém precise lembrar de mudá-las,
 * e uma borda nova escrita amanhã nasce correta.
 *
 * `kind` é o discriminante: a camada de exibição decide o que fazer olhando
 * para ele, nunca inspecionando texto de mensagem.
 *
 * Ver `openspec/changes/translate-api-errors-ptbr/design.md` — Decisões 3 e 5.
 */
export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'unreadable' | 'upload'

export interface ApiErrorOptions {
  /**
   * Opcional só para permitir `message` (ver abaixo) em fixture de teste que
   * constrói o erro direto, sem passar pela fábrica (`factory.ts`). Todo
   * código de produção passa `op` de verdade — nunca omita fora de teste.
   */
  op?: ApiOperation
  /** Texto PT-BR resolvido pelo dicionário. Vira o `message` do `Error`. */
  userMessage?: string
  /** O que realmente aconteceu — para log e diagnóstico, nunca para a tela. */
  technicalMessage?: string
  /**
   * Atalho legado para fixture de teste: define `userMessage` E
   * `technicalMessage` com o mesmo texto quando eles não vêm. Nenhum código
   * de produção deveria usar isto — sempre `httpError`/`networkError`/etc.
   * (`factory.ts`), que resolvem o texto certo pelo catálogo.
   */
  message?: string
  status?: number
  code?: string
  serverMessage?: string
  cause?: unknown
  responseBody?: unknown
  /** Segundos do cabeçalho `Retry-After` de um 429. Ver `ApiError.retryAfterSeconds`. */
  retryAfterSeconds?: number
}

/**
 * Lê o `Retry-After` de uma resposta, em segundos.
 *
 * Só a forma em segundos inteiros, que é a que o voucher-api escreve
 * (`RateLimitedFilter`). Ausente, vazio, zero, negativo ou em outra forma (a
 * data HTTP que a RFC também admite) volta `undefined` — "não sei quanto
 * esperar" — e nunca um número inventado.
 */
export function parseRetryAfter(header: string | null | undefined): number | undefined {
  if (!header || !/^\s*\d+\s*$/.test(header)) return undefined
  const seconds = Number(header)
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined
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
  /** 401 de `refuseSession`: o `tokenVersion` subiu ("Token has been revoked"). */
  SESSION_REVOKED: 'SESSION_REVOKED',
  /**
   * 401 de `refuseSession`: conta inativa ou ausente, token restrito ou
   * marcado para troca ("Token is no longer valid").
   */
  SESSION_INACTIVE: 'SESSION_INACTIVE',
} as const

export class ApiError extends Error {
  readonly kind: ApiErrorKind = 'http'

  readonly op?: ApiOperation
  readonly technicalMessage: string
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
  /**
   * Quanto esperar antes de tentar de novo, em segundos — o `Retry-After` que
   * a API manda junto do 429. Ausente quando a resposta não trouxe o cabeçalho
   * (ou o navegador não o entregou: ele precisa estar no
   * `Access-Control-Expose-Headers` da API).
   */
  readonly retryAfterSeconds?: number

  constructor(options: ApiErrorOptions) {
    const userMessage = options.userMessage ?? options.message ?? 'Algo deu errado.'
    super(userMessage, { cause: options.cause })

    // A API sempre manda `{ code, message }` nos erros de domínio; ler daqui
    // é o que permite às telas ramificarem por `err.code` em vez de
    // vasculhar `responseBody` a cada uso.
    const fromBody = readApiErrorBody(options.responseBody)

    this.name = 'ApiError'
    this.op = options.op
    this.technicalMessage = options.technicalMessage ?? options.message ?? userMessage
    this.status = options.status
    this.code = options.code ?? fromBody.code
    this.serverMessage = options.serverMessage ?? fromBody.serverMessage
    this.responseBody = options.responseBody
    this.retryAfterSeconds = options.retryAfterSeconds
  }

  /** O texto exibível. Igual a `message`, com o nome que diz o que ele é. */
  get userMessage(): string {
    return this.message
  }

  /**
   * "Não conseguimos falar com a API."
   *
   * Antes era só `status === undefined`, o que funcionava enquanto TODA falha
   * sem status fosse de rede. Com a hierarquia, o timeout também não tem
   * status — e ele deve continuar acionando o aviso de sistema indisponível,
   * porque do ponto de vista do usuário é a mesma coisa. Uma falha de upload,
   * que também não tem status, deliberadamente NÃO entra aqui: o storage é
   * outro serviço, e derrubar o banner global por causa dele seria mentira.
   *
   * A última condição (`kind === 'http'` sem `status`) é a forma legada:
   * código que ainda constrói `ApiError` direto (fixture de teste, ou um
   * `catch` que não passa pela fábrica) sem usar `NetworkError`/`TimeoutError`
   * continua sendo reconhecido como falha de rede.
   */
  get isNetworkError(): boolean {
    return (
      this.kind === 'network' ||
      this.kind === 'timeout' ||
      (this.kind === 'http' && this.status === undefined)
    )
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

  /** Uma linha só, para log — junta o que a tela não mostra. */
  describe(): string {
    return `[${this.kind}:${this.op ?? '?'}] ${this.technicalMessage}`
  }
}

/** A requisição não chegou a ter resposta: sem rede, DNS, recusa de conexão. */
export class NetworkError extends ApiError {
  override readonly kind = 'network' as const

  constructor(options: Omit<ApiErrorOptions, 'status' | 'code' | 'responseBody'>) {
    super(options)
    this.name = 'NetworkError'
  }
}

/**
 * A requisição estourou o tempo limite.
 *
 * Separado de `NetworkError` porque a leitura do usuário é outra: sem rede é
 * problema do lado dele e ele pode agir; timeout costuma ser lentidão do
 * servidor, onde a única ação é tentar de novo.
 */
export class TimeoutError extends ApiError {
  override readonly kind = 'timeout' as const

  constructor(options: Omit<ApiErrorOptions, 'status' | 'code' | 'responseBody'>) {
    super(options)
    this.name = 'TimeoutError'
  }
}

/**
 * Veio resposta, mas não dá para lê-la.
 *
 * O caso real: a API não tem filtro global de exceção, então um gateway ou
 * balanceador no meio do caminho responde HTML de erro — e em produção o
 * próprio fallback de SPA responde `index.html` se a URL da API estiver errada
 * (ver o comentário em `createRequestUrl`). Antes disso virar um tipo próprio,
 * o corpo em texto ia adiante como se fosse o payload esperado.
 */
export class UnreadableResponseError extends ApiError {
  override readonly kind = 'unreadable' as const

  constructor(options: Omit<ApiErrorOptions, 'code'>) {
    super(options)
    this.name = 'UnreadableResponseError'
  }
}

/** Falha no PUT direto para o storage, que não passa pela API. */
export class UploadError extends ApiError {
  override readonly kind = 'upload' as const

  constructor(options: Omit<ApiErrorOptions, 'code' | 'responseBody'>) {
    super(options)
    this.name = 'UploadError'
  }
}

/**
 * A falha não diz se o servidor aplicou o pedido: rede/timeout (sem status)
 * ou 5xx. A mesma regra do aviso global de "API fora do ar".
 *
 * Equivalente a `shouldNotifyHealth` (`api-client.ts`) — mesma regra, duas
 * bordas: esta função atende quem só tem o `ApiError` cru (`ResetPasswordPage.tsx`),
 * `shouldNotifyHealth` é a versão reusada por `downloadVoucherPdf`.
 */
export function isNoReliableAnswer(error: unknown): boolean {
  // Um erro que não é ApiError é bug de cliente, não falta de resposta.
  return error instanceof ApiError && (error.isNetworkError || error.isServerError)
}

/**
 * Uma ESCRITA que falhou assim pode ter sido aplicada no servidor: sem
 * resposta confiável (`isNoReliableAnswer`) ou um 2xx cujo corpo não se lê
 * (`UnreadableResponseError` — o servidor respondeu sucesso, mas um proxy
 * trocou o corpo). Um 4xx, ou um erro que nem é `ApiError`, não.
 */
export function isWriteOutcomeUnknown(error: unknown): boolean {
  return isNoReliableAnswer(error) || error instanceof UnreadableResponseError
}
