import { ApiError } from '../../lib/api/api-error'
import { API_CODE_MESSAGES } from '../../lib/errors/sharedMessages'

/**
 * 403/404 de uma rota de usuário (`/users/{id}` e as ações de senha), iguais
 * na página do usuário e na criação/edição.
 */
export const USER_ACCESS_STATUS_MESSAGES = {
  403: 'Seu usuário não tem permissão para gerenciar este usuário.',
  404: 'Este usuário não existe mais ou está fora do seu escopo.',
  // Rotas de admin com argon2 têm limite de taxa (429 sem `code`).
  429: 'Muitas tentativas seguidas. Aguarde um pouco e tente de novo.',
} as const

/**
 * A própria senha se troca em Minha conta (/conta), nunca pelas telas de
 * usuário. O texto é o do catálogo (`CANNOT_RESET_OWN_PASSWORD`): o aviso da
 * tela e a recusa da API dizem a mesma frase.
 */
export const OWN_PASSWORD_HINT = API_CODE_MESSAGES.CANNOT_RESET_OWN_PASSWORD

/**
 * PP-250 — as recusas de e-mail das escritas de usuário (`POST /users`,
 * `PATCH /users/{id}`), com o texto do catálogo compartilhado. Cada página
 * espalha este mapa no `byCode` do `describeApiError`.
 */
export const USER_EMAIL_CODE_MESSAGES = {
  EMAIL_TAKEN: API_CODE_MESSAGES.EMAIL_TAKEN,
  LOGIN_EMAIL_MISMATCH: API_CODE_MESSAGES.LOGIN_EMAIL_MISMATCH,
  EMAIL_CHANGE_UNAVAILABLE: API_CODE_MESSAGES.EMAIL_CHANGE_UNAVAILABLE,
} as const

/**
 * A recusa é sobre o endereço digitado no campo "E-mail"? Então ela aparece
 * também embaixo do campo (além do toast): `EMAIL_TAKEN` — outro endereço
 * resolve — e `LOGIN_EMAIL_MISMATCH`. `EMAIL_CHANGE_UNAVAILABLE` não: nenhum
 * endereço resolve, é o ambiente. `null` = não é do campo.
 */
export function emailFieldErrorOf(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === 'EMAIL_TAKEN') return USER_EMAIL_CODE_MESSAGES.EMAIL_TAKEN
  if (error.code === 'LOGIN_EMAIL_MISMATCH') return USER_EMAIL_CODE_MESSAGES.LOGIN_EMAIL_MISMATCH
  return null
}

/**
 * O aviso depois de um PATCH que pediu a troca de e-mail (PP-250): a troca
 * fica pendente até o endereço novo confirmar. Só quando a pendência da
 * resposta É o endereço enviado (`requested`): uma mudança só de caixa grava
 * direto e deixa intacta uma troca pendente que já existia — nenhum link saiu
 * agora, e o aviso não pode dizer que saiu. `null` também quando a resposta
 * não traz troca pendente (o e-mail reenviado era o atual, ou uma API
 * anterior).
 */
export function pendingEmailNotice(
  user: { pendingEmail?: string | null } | null | undefined,
  requested: string | undefined,
) {
  const pending = user?.pendingEmail?.trim()
  if (!pending || requested === undefined) return null
  if (pending.toLowerCase() !== requested.trim().toLowerCase()) return null
  return {
    title: 'Confirmação de e-mail enviada',
    description: `Enviamos um link para ${pending}. O e-mail atual continua valendo para entrar até o novo ser confirmado.`,
  }
}

/**
 * PP-419: o e-mail de uma conta que não tinha nenhum (legado) não fica
 * pendente — a API o grava na hora como e-mail e login, ainda não validado, e
 * manda o link de validação (quando a validação está ligada, o que a tela não
 * sabe: o texto não afirma o envio). Só quando o e-mail da resposta É o
 * enviado e a conta não tinha e-mail antes; uma mudança só de caixa também
 * grava direto, mas não manda link nenhum — fica no "Usuário atualizado".
 */
export function emailFilledNotice(
  user: { email?: string | null } | null | undefined,
  requested: string | undefined,
  previousEmail: string | null | undefined,
) {
  if (requested === undefined || previousEmail?.trim()) return null
  const written = user?.email?.trim()
  if (!written || written.toLowerCase() !== requested.trim().toLowerCase()) return null
  return {
    title: 'E-mail cadastrado',
    description: `${written} já é o e-mail de entrada. Se a validação de e-mail estiver ativa, enviamos um link para validá-lo.`,
  }
}

/** PP-419: a ajuda do campo "E-mail" na edição de uma conta sem e-mail. */
export const EMAIL_FILL_HELP =
  'O e-mail passa a valer na hora. Se a validação de e-mail estiver ativa, enviaremos um link para validá-lo.'
