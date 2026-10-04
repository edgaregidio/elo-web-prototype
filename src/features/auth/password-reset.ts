/**
 * A validade do link, em texto, a partir do `expiresInMinutes` da resposta 202
 * (`PasswordResetAcceptedDto`, PP-40). Sem o campo (ou fora do formato), um
 * texto neutro, sem número — o front não guarda cópia do valor do servidor.
 */
export function linkValidityText(minutes: unknown): string {
  if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes <= 0) {
    return 'O link vale por tempo limitado.'
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60
    return `O link vale por ${hours} ${hours === 1 ? 'hora' : 'horas'}.`
  }
  return `O link vale por ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`
}

/** Mensagem neutra quando a resposta 202 não trouxer a dela. */
export const PASSWORD_RESET_ACCEPTED_FALLBACK =
  'Se o e-mail ou login estiver cadastrado, você receberá um link de redefinição.'

/**
 * O token do link de redefinição, lido do FRAGMENTO (`/redefinir-senha#<token>`)
 * — o mesmo para a rota e a página. Sem decodificar: o token é base64url (só
 * caracteres seguros na URL). `''` = link sem token.
 */
export function readResetToken(location: { hash: string }): string {
  return location.hash.startsWith('#') ? location.hash.slice(1) : ''
}

/** Limite do `PasswordResetConfirmDto.newPassword` no voucher-api (PP-40). */
export const RESET_PASSWORD_MAX_LENGTH = 128
