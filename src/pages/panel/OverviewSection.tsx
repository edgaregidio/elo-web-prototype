import { Building2, Mail, ShieldCheck, User as UserIcon } from 'lucide-react'
import { InfoRow } from '../../components/detail/InfoRow'
import { useAuth } from '../../features/auth/context/use-auth'
import { describeScope } from '../../features/auth/scope/scope-summary'
import { EmailVerifiedBadge } from '../../features/auth/components/EmailVerifiedBadge'
import { ResendEmailVerificationButton } from '../../features/auth/components/ResendEmailVerificationButton'
import { PendingEmailNotice } from '../../features/users/components/PendingEmailNotice'

/**
 * Visão geral do painel (PP-258): só leitura, direto de `useAuth().user` —
 * nome, e-mail, perfil e vínculo já chegam com a sessão, sem chamada nova.
 *
 * O selo "validado"/a pendência de troca (PP-247/PP-248/PP-250) ficam NESTE
 * bloco, não dentro do grid: o `InfoRow` da linha "E-mail" já mostra o
 * endereço cru, então o selo e o aviso só precisam aparecer uma vez, perto
 * dele — repetir o endereço aqui seria a mesma informação duas vezes na tela.
 */
export function OverviewSection() {
  const { user } = useAuth()

  const roleLabel =
    typeof user?.role === 'object' && user?.role !== null
      ? (user.role as { label?: string; name?: string }).label ||
        (user.role as { label?: string; name?: string }).name ||
        '—'
      : typeof user?.role === 'string'
        ? user.role
        : '—'

  const scopeLabel = user ? describeScope(user).label || '—' : '—'
  const email = user?.email?.trim() || null
  // O reenvio só com a validação ligada no ambiente: desligada, a API
  // responde 202 sem mandar nada, e a tela diria "Link enviado".
  const resendAction = user?.emailVerificationEnabled ? <ResendEmailVerificationButton /> : null

  return (
    <div className="rounded-[28px] border border-border bg-card/40 shadow-sm p-6 flex flex-col gap-4">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-text-muted">Visão geral</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <InfoRow icon={<UserIcon size={16} />} label="Nome" value={user?.name || '—'} />
        <InfoRow icon={<Mail size={16} />} label="E-mail" value={user?.email || '—'} />
        <InfoRow icon={<ShieldCheck size={16} />} label="Perfil" value={roleLabel} />
        <InfoRow icon={<Building2 size={16} />} label="Vínculo" value={scopeLabel} />
      </div>
      {email && (
        <div className="flex flex-wrap items-center gap-3">
          <EmailVerifiedBadge
            email={email}
            // Com a validação desligada no ambiente, ninguém é validado: sem selo.
            emailVerified={user?.emailVerificationEnabled ? user.emailVerified : undefined}
          />
        </div>
      )}
      <PendingEmailNotice
        pendingEmail={user?.pendingEmail}
        self
        hasCurrentEmail={!!email}
        action={resendAction}
      />
    </div>
  )
}
