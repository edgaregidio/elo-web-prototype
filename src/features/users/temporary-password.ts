/**
 * Validade da senha temporária em texto (PP-42/PP-204) — o ÚNICO lugar com
 * esse valor no front. Onde a API já devolveu a validade (`expiresAt`), a
 * tela mostra o horário de lá; isto serve só para os textos ditos ANTES da
 * geração (botão, confirmação, checkbox da criação). Espelha
 * `TEMPORARY_PASSWORD_TTL_HOURS` do voucher-api.
 */
export const TEMPORARY_PASSWORD_TTL_SHORT = '2 h'
export const TEMPORARY_PASSWORD_TTL_LONG = '2 horas'

/**
 * Mínimo padrão de uma senha marcada como temporária na criação (PP-204): o
 * `TEMPORARY_PASSWORD_LENGTH` padrão do voucher-api, contado como lá
 * (`passwordLength`). O gerador devolve o mínimo vigente (`minLength`), que
 * substitui este na tela; o servidor ainda responde 400
 * `TEMPORARY_PASSWORD_TOO_SHORT` se o ambiente exigir mais.
 */
export const TEMPORARY_PASSWORD_MIN_LENGTH = 12

export function temporaryPasswordTooShortMessage(minLength: number): string {
  return `Senha temporária precisa ter pelo menos ${minLength} caracteres. Use "Gerar senha" para uma.`
}
