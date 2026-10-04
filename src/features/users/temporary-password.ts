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
 * Mínimo de uma senha marcada como temporária na criação (PP-204): o
 * `TEMPORARY_PASSWORD_LENGTH` padrão do voucher-api, contado como lá
 * (`passwordLength`, em src/lib/password-length.ts). O ambiente pode subir esse valor — aí quem
 * responde é a API, com 400 `TEMPORARY_PASSWORD_TOO_SHORT`.
 */
export const TEMPORARY_PASSWORD_MIN_LENGTH = 12

export const TEMPORARY_PASSWORD_TOO_SHORT_MESSAGE = `Senha temporária precisa ter pelo menos ${TEMPORARY_PASSWORD_MIN_LENGTH} caracteres. Use "Gerar senha" para uma.`
