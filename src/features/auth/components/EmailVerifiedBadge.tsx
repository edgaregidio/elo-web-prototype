import { CheckCircle2, MailWarning } from 'lucide-react'

interface EmailVerifiedBadgeProps {
  /** O e-mail ATUAL da conta, como o servidor devolveu (não o que está sendo digitado). */
  email: string | null | undefined
  /** `emailVerified` da resposta; ausente numa API anterior à PP-247. */
  emailVerified: boolean | undefined
}

/**
 * PP-248 — "Validado" / "Não validado" ao lado do e-mail, para quem pode ver a
 * conta: a própria pessoa em `/conta` e o administrador na edição do usuário
 * (GAV e parceiro).
 *
 * Nada sem e-mail (não há o que validar) e nada quando a resposta não traz
 * `emailVerified` — a tela não chuta.
 */
export function EmailVerifiedBadge({ email, emailVerified }: EmailVerifiedBadgeProps) {
  if (emailVerified === undefined || !email?.trim()) return null
  return emailVerified ? (
    <span
      data-testid="email-verified-badge"
      className="inline-flex items-center gap-1 rounded-full bg-green-500/10 px-2.5 py-0.5 text-xs font-semibold text-green-600 dark:text-green-400"
    >
      <CheckCircle2 size={12} aria-hidden="true" />
      Validado
    </span>
  ) : (
    <span
      data-testid="email-verified-badge"
      className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400"
    >
      <MailWarning size={12} aria-hidden="true" />
      Não validado
    </span>
  )
}
