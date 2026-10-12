import { isValidEmail } from '../../../lib/email'

/** Sem nada digitado (ou só espaços). */
export const EMAIL_REQUIRED_MESSAGE = 'Informe o e-mail.'
/** Digitado, mas fora do formato de e-mail. */
export const EMAIL_INVALID_MESSAGE = 'Informe um e-mail válido.'

/**
 * Regra do campo "E-mail", comum ao login e ao "Esqueci minha senha" (PP-250:
 * o e-mail é a credencial). Só espaços não identifica ninguém; fora do formato
 * também não — a API não acharia conta nenhuma. O valor enviado é o digitado
 * (a API apara e ignora a caixa). `null` = válido.
 */
export function emailFieldError(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed === '') return EMAIL_REQUIRED_MESSAGE
  return isValidEmail(trimmed) ? null : EMAIL_INVALID_MESSAGE
}
