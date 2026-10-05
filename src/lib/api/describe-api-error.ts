import { ApiError } from './api-error'

/**
 * Como um formulário traduz a recusa da API para o operador.
 *
 * `byCode` vence `byStatus`, que vence `fallback`: o `code` é a única coisa
 * que o backend promete estável (ver `ApiErrorDto`), o status separa o que
 * não tem código (404, 409 sem `code`, 403 comum) e o fallback é a frase da
 * OPERAÇÃO — "não foi possível cadastrar o benefício" —, nunca uma frase
 * genérica do client como "A API respondeu com status 422".
 */
export interface ApiErrorTranslation {
  byCode?: Partial<Record<string, string>>
  byStatus?: Partial<Record<number, string>>
  /** Frase para qualquer 5xx sem código nem status mapeados (o servidor falhou). */
  serverError?: string
  fallback: string
}

/**
 * Códigos que QUALQUER formulário pode receber, com a frase que vale para
 * todos eles. Cada página espalha este mapa no seu `byCode` e sobrescreve
 * o que tiver leitura própria no contexto dela.
 */
export const COMMON_API_ERROR_MESSAGES = {
  /** 409 de qualquer escrita local em master data espelhado do TSE. */
  TSE_OWNED_RESOURCE_READ_ONLY:
    'Este cadastro é espelhado do TSE e a edição local está desligada. Altere no TSE.',
  /** 403 com código: a permissão existe, falta ser superadmin Pagana. */
  SUPERADMIN_REQUIRED: 'Esta ação exige um superadmin Pagana.',
  /** 403 com código: o operador não tem vínculo ativo com empresa nenhuma. */
  NO_ACTIVE_MEMBERSHIP:
    'Seu usuário ainda não está vinculado a nenhuma empresa. Procure um superadmin.',
  /** Não é um `code` da API: é o rótulo interno para `ApiError.isNetworkError`. */
  NETWORK: 'Sem resposta do servidor. Verifique sua conexão e tente novamente.',
} as const

export function describeApiError(err: unknown, translation: ApiErrorTranslation): string {
  if (!(err instanceof ApiError)) return translation.fallback

  if (err.isNetworkError) return COMMON_API_ERROR_MESSAGES.NETWORK

  const byCode = err.code !== undefined ? translation.byCode?.[err.code] : undefined
  if (byCode) return byCode

  const byStatus = err.status !== undefined ? translation.byStatus?.[err.status] : undefined
  if (byStatus) return byStatus

  if (err.isServerError && translation.serverError) return translation.serverError

  return translation.fallback
}
