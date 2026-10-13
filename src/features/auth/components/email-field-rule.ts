/** Sem nada digitado (ou só espaços). */
export const EMAIL_REQUIRED_MESSAGE = 'Informe o e-mail.'
/** Digitado, mas sem `@`: um login antigo, não um e-mail. */
export const EMAIL_INVALID_MESSAGE = 'Informe um e-mail válido.'

/**
 * Regra do campo "E-mail", comum ao login e ao "Esqueci minha senha" (PP-250:
 * o e-mail é a credencial). Só espaços não identifica ninguém, e sem `@` é um
 * login antigo, não um e-mail. O resto do formato fica com a API, de
 * propósito: a migration gravou como e-mail logins legados que o
 * `isValidEmail` recusaria (`ana@gav.c`, `ana@gav.com.`), e o login só
 * procura `lower(email) = lower(trim(valor))` — recusar aqui travaria essas
 * contas no login e no "Esqueci minha senha". O valor enviado é o digitado
 * (a API apara e ignora a caixa). `null` = válido.
 */
export function emailFieldError(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed === '') return EMAIL_REQUIRED_MESSAGE
  return trimmed.includes('@') ? null : EMAIL_INVALID_MESSAGE
}
