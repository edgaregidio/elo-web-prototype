/**
 * Validade da senha temporária em texto (PP-42/PP-204) — o ÚNICO lugar com
 * esse valor no front. Onde a API já devolveu a validade (`expiresAt`), a
 * tela mostra o horário de lá; isto serve só para os textos ditos ANTES da
 * geração (botão, confirmação, checkbox da criação). Espelha
 * `TEMPORARY_PASSWORD_TTL_HOURS` do voucher-api.
 */
export const TEMPORARY_PASSWORD_TTL_SHORT = '2 h'
export const TEMPORARY_PASSWORD_TTL_LONG = '2 horas'
