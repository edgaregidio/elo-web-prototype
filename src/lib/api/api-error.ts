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
  op: ApiOperation
  /** Texto PT-BR resolvido pelo dicionário. Vira o `message` do `Error`. */
  userMessage: string
  /** O que realmente aconteceu — para log e diagnóstico, nunca para a tela. */
  technicalMessage: string
  status?: number
  code?: string
  cause?: unknown
  responseBody?: unknown
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind = 'http'

  readonly op: ApiOperation
  readonly technicalMessage: string
  readonly status?: number
  readonly code?: string
  readonly responseBody?: unknown

  constructor(options: ApiErrorOptions) {
    super(options.userMessage, { cause: options.cause })

    this.name = 'ApiError'
    this.op = options.op
    this.technicalMessage = options.technicalMessage
    this.status = options.status
    this.code = options.code
    this.responseBody = options.responseBody
  }

  /** O texto exibível. Igual a `message`, com o nome que diz o que ele é. */
  get userMessage(): string {
    return this.message
  }

  /**
   * "Não conseguimos falar com a API."
   *
   * Antes era `status === undefined`, o que só funcionava enquanto TODA falha
   * sem status fosse de rede. Com a hierarquia, o timeout também não tem
   * status — e ele deve continuar acionando o aviso de sistema indisponível,
   * porque do ponto de vista do usuário é a mesma coisa. Uma falha de upload,
   * que também não tem status, deliberadamente NÃO entra aqui: o storage é
   * outro serviço, e derrubar o banner global por causa dele seria mentira.
   */
  get isNetworkError(): boolean {
    return this.kind === 'network' || this.kind === 'timeout'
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

  /** Uma linha só, para log — junta o que a tela não mostra. */
  describe(): string {
    return `[${this.kind}:${this.op}] ${this.technicalMessage}`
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
