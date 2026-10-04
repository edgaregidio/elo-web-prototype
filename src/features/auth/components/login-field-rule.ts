/**
 * Regra do campo, comum ao login e ao esqueci: só espaços não identifica
 * ninguém. O valor enviado continua cru. `null` = válido.
 */
export function loginFieldError(value: string): string | null {
  return value.trim() === '' ? 'Informe o e-mail ou login.' : null
}
