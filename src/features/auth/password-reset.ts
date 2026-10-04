/**
 * Validade do link de redefinição em texto — o ÚNICO lugar com esse valor no
 * front. Espelha `PASSWORD_RESET_TTL_MINUTES` do voucher-api
 * (`apps/voucher-api/src/access/password-reset-ttl.ts`, PP-40): a mensagem
 * da resposta 202 não traz a validade.
 */
export const PASSWORD_RESET_TTL_TEXT = '30 minutos'

/** Mensagem neutra quando a resposta 202 não trouxer a dela. */
export const PASSWORD_RESET_ACCEPTED_FALLBACK =
  'Se o e-mail estiver cadastrado, você receberá um link de redefinição.'

/** Limite do `PasswordResetConfirmDto.newPassword` no voucher-api (PP-40). */
export const RESET_PASSWORD_MAX_LENGTH = 128
