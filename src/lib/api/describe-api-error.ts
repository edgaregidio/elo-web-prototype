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
  /**
   * 409 ao tentar alterar um campo que é do TSE num cadastro espelhado. Desde
   * o PP-497 não há chave que libere a edição local: o campo é do TSE, ponto.
   */
  TSE_OWNED_RESOURCE_READ_ONLY:
    'Este dado vem do TSE e só pode ser alterado lá.',
  /** 403 com código: a permissão existe, falta ser superadmin Pagana. */
  SUPERADMIN_REQUIRED: 'Esta ação exige um superadmin Pagana.',
  /** 403 com código: o operador não tem vínculo ativo com empresa nenhuma. */
  NO_ACTIVE_MEMBERSHIP:
    'Seu usuário ainda não está vinculado a nenhuma empresa. Procure um superadmin.',
  /** 409 ao editar ou arquivar um perfil fixo (contratual). */
  PROFILE_IMMUTABLE: 'Este perfil é fixo e não pode ser alterado nem arquivado.',
  /** 400: o login identifica a credencial e não muda depois da criação. */
  LOGIN_IMMUTABLE: 'O login não pode ser alterado depois que a conta é criada.',
  /** 403: quem pediu (ou quem receberia) a permissão não decide o próprio pedido. */
  GRANT_SELF_APPROVAL:
    'Você não pode aprovar ou recusar um pedido feito por você ou para a sua própria conta.',
  /** 403: usuários de parceiro seguem o perfil, sem permissões temporárias. */
  PARTNER_PERMISSIONS_FIXED:
    'Usuários de parceiro têm permissões fixas pelo perfil e não aceitam permissões temporárias.',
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
