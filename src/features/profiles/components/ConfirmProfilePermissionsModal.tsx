import { Dialog } from '../../../components/common/Dialog'
import { usePermissionPresentation } from '../../auth/hooks/use-permission-presentation'
import type { PermissionName } from '../../auth/permissions/permission-catalog'

interface ConfirmProfilePermissionsModalProps {
  added: PermissionName[]
  removed: PermissionName[]
  /** Usuários que hoje têm o perfil; ausente quando a API não o informou. */
  userCount?: number
  /** O usuário logado tem este perfil: a edição encerra a sessão dele também. */
  includesCurrentUser?: boolean
  onConfirm: () => void
  onCancel: () => void
  pending?: boolean
}

function impactText(userCount: number | undefined): string {
  if (userCount === undefined) {
    return 'Esta alteração vale agora para todos os usuários deste perfil e encerra as sessões deles'
  }
  if (userCount === 0) return 'Nenhum usuário será afetado agora.'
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
  flags: PermissionName[]
  testId: string
  tone: string
}) {
  const { labelOf } = usePermissionPresentation()
  if (flags.length === 0) return null
  return (
    <div data-testid={testId}>
      <h4 className={`text-xs font-semibold uppercase ${tone}`}>{title}</h4>
      <ul className="mt-1 space-y-1">
        {flags.map((flag) => (
          <li key={flag} className="text-sm text-text-base">
            {labelOf(flag)}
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
  includesCurrentUser = false,
  onConfirm,
  onCancel,
  pending = false,
}: ConfirmProfilePermissionsModalProps) {
  return (
    <Dialog
      title="Alterar as permissões do perfil?"
      onClose={onCancel}
      dismissible={!pending}
      actions={
        <>
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="cursor-pointer rounded-2xl border border-border px-5 py-3 text-xs font-semibold uppercase tracking-wider text-text-base transition-all hover:bg-surface disabled:opacity-45"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className="cursor-pointer rounded-xl bg-primary px-5 py-3 text-xs font-semibold uppercase tracking-wider text-white transition-all hover:bg-primary-hover disabled:cursor-wait disabled:opacity-45"
          >
            {pending ? 'Salvando...' : 'Confirmar e salvar'}
          </button>
        </>
      }
    >
      <p className="font-semibold leading-relaxed">{impactText(userCount)}</p>
      {includesCurrentUser && (
        <p className="mt-2 font-bold text-amber-700">
          Inclusive a sua: você precisará entrar de novo.
        </p>
      )}
      <div className="mt-4 space-y-3">
        <FlagList title="Passam a ter" flags={added} testId="profile-added" tone="text-green-600" />
        <FlagList
          title="Deixam de ter"
          flags={removed}
          testId="profile-removed"
          tone="text-red-600"
        />
      </div>
    </Dialog>
  )
}
