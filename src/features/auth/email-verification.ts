import { readResetToken } from './password-reset'

/**
 * O token do link de validação de e-mail (PP-247), lido do FRAGMENTO
 * (`/validar-email#<token>`) — o mesmo formato e a mesma leitura do link de
 * redefinição de senha: o fragmento não sai do navegador (não vai ao servidor,
 * aos logs do CDN nem ao `Referer`). `''` = link sem token.
 */
export function readEmailVerificationToken(location: { hash: string }): string {
  return readResetToken(location)
}

/**
 * Quanto o botão "Enviar link de validação" fica desligado depois de um envio
 * aceito, em segundos. O limite real é do servidor (links por hora, com 429 e
 * `Retry-After`); isto só evita o clique repetido de quem não viu o e-mail
 * chegar ainda — cada clique invalida o link anterior.
 */
export const RESEND_COOLDOWN_SECONDS = 60

/** Sem `Retry-After` no 429, a espera que a tela assume. */
export const RATE_LIMIT_FALLBACK_SECONDS = 60

/**
 * O aviso de e-mail não validado fechado nesta sessão. Fica no
 * `sessionStorage` (some ao fechar a aba) e é apagado no fim da sessão
 * (`clearEmailBannerDismissal`, no teardown do `AuthProvider`): fechar o aviso
 * vale só até a próxima entrada — nunca para sempre. Guarda o id da conta: um
 * aviso fechado por uma conta não some para outra que entre na mesma aba.
 */
const DISMISSED_KEY = 'email-verification-banner-dismissed'

export function isEmailBannerDismissed(userId: string): boolean {
  try {
    return window.sessionStorage.getItem(DISMISSED_KEY) === userId
  } catch {
    return false
  }
}

export function dismissEmailBanner(userId: string): void {
  try {
    window.sessionStorage.setItem(DISMISSED_KEY, userId)
  } catch {
    // Sem storage, o aviso fecha só nesta tela (o estado do componente).
  }
}

export function clearEmailBannerDismissal(): void {
  try {
    window.sessionStorage.removeItem(DISMISSED_KEY)
  } catch {
    // Storage indisponível não pode impedir o logout.
  }
}
