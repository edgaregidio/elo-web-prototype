import { ShieldAlert } from 'lucide-react'
import { PERMISSION_PRESENTATION } from '../permission-presentation'
import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'

interface ConfirmProfilePermissionsModalProps {
  added: PermissionFlag[]
  removed: PermissionFlag[]
  /** Usuários que hoje têm o perfil; ausente quando a API não o informou. */
  userCount?: number
  onConfirm: () => void
  onCancel: () => void
  pending?: boolean
}

function impactText(userCount: number | undefined): string {
  if (userCount === undefined) {
    return 'Esta alteração vale agora para todos os usuários deste perfil e encerra as sessões deles'
  }
  if (userCount === 0) return 'Nenhum usuário tem este perfil agora'
  if (userCount === 1) return 'Esta alteração vale agora para 1 usuário e encerra a sessão dele'
  return `Esta alteração vale agora para ${userCount} usuários e encerra as sessões deles`
}

function FlagList({
  title,
  flags,
  testId,
  tone,
}: {
  title: string
  flags: PermissionFlag[]
  testId: string
  tone: string
}) {
  if (flags.length === 0) return null
  return (
    <div data-testid={testId}>
      <h4 className={`text-xs font-black uppercase ${tone}`}>{title}</h4>
      <ul className="mt-1 space-y-1">
        {flags.map((flag) => (
          <li key={flag} className="text-sm text-text-base">
            {PERMISSION_PRESENTATION[flag]?.label ?? flag}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** PP-368: confirma a edição das permissões de um perfil, com o diff e o impacto. */
export function ConfirmProfilePermissionsModal({
  added,
  removed,
  userCount,
  onConfirm,
  onCancel,
  pending = false,
}: ConfirmProfilePermissionsModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-profile-permissions-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-[32px] border border-border bg-card p-6 shadow-2xl">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600">
          <ShieldAlert size={22} />
        </div>
        <h3
          id="confirm-profile-permissions-title"
          className="mt-5 text-2xl font-black tracking-tighter text-text-base"
        >
          Alterar as permissões do perfil?
        </h3>
        <p className="mt-2 text-sm font-semibold leading-relaxed text-text-muted">
          {impactText(userCount)}
        </p>
        <div className="mt-4 space-y-3">
          <FlagList
            title="Passam a ter"
            flags={added}
            testId="profile-added"
            tone="text-green-600"
          />
          <FlagList
            title="Deixam de ter"
            flags={removed}
            testId="profile-removed"
            tone="text-red-600"
          />
        </div>
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="cursor-pointer rounded-2xl border border-border px-5 py-3 text-xs font-black uppercase tracking-widest text-text-base transition-all hover:bg-page disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className="cursor-pointer rounded-2xl bg-primary px-5 py-3 text-xs font-black uppercase tracking-widest text-white transition-all hover:bg-primary-hover disabled:cursor-wait disabled:opacity-60"
          >
            {pending ? 'Salvando...' : 'Confirmar e salvar'}
          </button>
        </div>
      </div>
    </div>
  )
}
