import { Building2, Mail, ShieldCheck, User as UserIcon } from 'lucide-react'
import { InfoRow } from '../../components/detail/InfoRow'
import { useAuth } from '../../features/auth/context/use-auth'
import { describeScope } from '../../features/auth/scope/scope-summary'

/**
 * Visão geral do painel (PP-258): só leitura, direto de `useAuth().user` —
 * nome, e-mail, perfil e vínculo já chegam com a sessão, sem chamada nova.
 * Espaço reservado (sem badge ainda) pra "e-mail validado" do PP-247/PP-248.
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

  return (
    <div className="rounded-[28px] border border-border bg-card/40 shadow-sm p-6 flex flex-col gap-4">
      <h2 className="text-sm font-black uppercase tracking-widest text-text-muted">Visão geral</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <InfoRow icon={<UserIcon size={16} />} label="Nome" value={user?.name || '—'} />
        <InfoRow icon={<Mail size={16} />} label="E-mail" value={user?.email || '—'} />
        <InfoRow icon={<ShieldCheck size={16} />} label="Perfil" value={roleLabel} />
        <InfoRow icon={<Building2 size={16} />} label="Vínculo" value={scopeLabel} />
      </div>
    </div>
  )
}
