import { useId } from 'react'
import { diffProfilePermissions } from '../profile-diff'
import { usePermissionPresentation } from '../../auth/hooks/use-permission-presentation'
import type { PermissionName } from '../../auth/permissions/permission-catalog'
import type { PermissionProfile } from '../types/profile.types'
import { PermissionChannelBadge } from './PermissionChannelBadge'
import { PermissionGroups } from './PermissionGroups'

interface ProfilePickerProps {
  profiles: readonly PermissionProfile[]
  kind: 'gav' | 'partner'
  value: string
  onChange: (roleId: string) => void
  isPagana: boolean
  /** O perfil já gravado na conta (edição): quando difere de `value`, mostra o diff. */
  currentRoleId?: string
  /**
   * PP-504: o perfil atual como o usuário o descreve (id e nome). A lista de
   * perfis esconde os arquivados; sem isto, um usuário num perfil arquivado
   * abriria o seletor em branco. Só vale quando o perfil não está na lista.
   */
  currentProfile?: { id: string; label: string }
  disabled?: boolean
  /** Falso esconde a lista de permissões (decisão D-5 / PP-366). */
  showPermissions?: boolean
}

const RESTRICTED_REASON =
  'Perfis restritos incluem administração de empresa. Só a Pagana pode atribuir esses perfis.'
export const SESSIONS_ENDED_NOTICE = 'As sessões deste usuário serão encerradas ao salvar.'

function PermissionRow({ flag }: { flag: PermissionName }) {
  const { labelOf, channelOf } = usePermissionPresentation()
  const channel = channelOf(flag)
  return (
    <li className="flex items-center justify-between gap-3 text-sm text-text-base">
      <span className="min-w-0 break-words">{labelOf(flag)}</span>
      {channel && <PermissionChannelBadge channel={channel} />}
    </li>
  )
}

function DiffList({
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

export function ProfilePicker({
  profiles,
  kind,
  value,
  onChange,
  isPagana,
  currentRoleId,
  currentProfile,
  disabled = false,
  showPermissions = true,
}: ProfilePickerProps) {
  const reasonId = useId()
  const presentation = usePermissionPresentation()
  const options = profiles.filter((profile) => profile.kind === kind)
  const selected = options.find((profile) => profile.id === value)
  const current = currentRoleId
    ? profiles.find((profile) => profile.id === currentRoleId)
    : undefined
  // Perfil atual fora da lista deste tipo: opção só de leitura, com o nome do
  // usuário. Ou está ARQUIVADO (fora de `/profiles`), ou é de OUTRO TIPO de
  // conta (atribuído antes do PP-360; está na lista, com o outro `kind`).
  const archivedCurrent =
    currentProfile && !options.some((profile) => profile.id === currentProfile.id)
      ? currentProfile
      : undefined
  const otherKindCurrent =
    archivedCurrent !== undefined && profiles.some((profile) => profile.id === archivedCurrent.id)
  const hasLockedOption = !isPagana && options.some((profile) => profile.restricted)
  // `permissions` ausente = a API não as mostra a este usuário (só pagana ou
  // quem gerencia vínculos de empresa as recebe): desconhecido, não vazio.
  const selectedPermissions = selected?.permissions
  const diff =
    selectedPermissions && current?.permissions && current.id !== selected?.id
      ? diffProfilePermissions(current.permissions, selectedPermissions)
      : null
  const changed = Boolean(currentRoleId) && Boolean(value) && currentRoleId !== value

  return (
    <div className="space-y-4">
      <label className="block text-xs font-bold text-text-muted">
        Perfil
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-describedby={hasLockedOption ? reasonId : undefined}
          className="mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base disabled:cursor-not-allowed disabled:opacity-45"
        >
          {!selected && !archivedCurrent && <option value="">Selecione um perfil</option>}
          {archivedCurrent && (
            <option value={archivedCurrent.id} disabled>
              {archivedCurrent.label} {otherKindCurrent ? '(outro tipo de conta)' : '(arquivado)'}
            </option>
          )}
          {options.map((profile) => (
            <option
              key={profile.id}
              value={profile.id}
              disabled={!isPagana && Boolean(profile.restricted)}
            >
              {profile.label}
              {profile.restricted ? ' (restrito)' : ''}
            </option>
          ))}
        </select>
      </label>
      {hasLockedOption && (
        <p id={reasonId} className="text-xs font-medium text-text-muted">
          {RESTRICTED_REASON}
        </p>
      )}
      {archivedCurrent && value === archivedCurrent.id && (
        <p className="text-xs font-medium text-text-muted">
          {otherKindCurrent
            ? 'Este perfil é de outro tipo de conta (atribuído antes da regra de tipos): continua valendo para este usuário, mas não pode ser escolhido de novo. Escolha um perfil deste tipo para trocar.'
            : 'Este perfil está arquivado: continua valendo para quem já o tem, mas não pode ser dado a outros usuários. Escolha outro perfil para trocar.'}
        </p>
      )}
      {selected && (
        <div>
          <p className="font-mono text-xs text-text-muted">{selected.name}</p>
          {selected.description && (
            <p className="mt-1 text-xs text-text-muted">{selected.description}</p>
          )}
        </div>
      )}
      {selected && showPermissions && (
        <section
          aria-label="Permissões do perfil"
          className="rounded-2xl border border-border bg-input/25 p-4"
        >
          <h3 className="text-sm font-semibold text-text-base">Permissões do perfil</h3>
          {selected.permissions === undefined ? (
            <p className="mt-2 text-sm text-text-muted">
              As permissões deste perfil não estão visíveis para o seu usuário.
            </p>
          ) : selected.permissions.length === 0 ? (
            <p className="mt-2 text-sm text-text-muted">Este perfil não tem permissões.</p>
          ) : (
            <PermissionGroups
              groups={presentation.group(selected.permissions)}
              className="mt-2 space-y-3"
            >
              {(group) => (
                <ul className="space-y-1.5">
                  {group.names.map((flag) => (
                    <PermissionRow key={flag} flag={flag} />
                  ))}
                </ul>
              )}
            </PermissionGroups>
          )}
        </section>
      )}
      {diff && (diff.added.length > 0 || diff.removed.length > 0) && (
        <section
          aria-label="O que muda com a troca de perfil"
          className="grid gap-3 rounded-2xl border border-border p-4 sm:grid-cols-2"
        >
          <DiffList
            title="Entra"
            flags={diff.added}
            testId="profile-diff-added"
            tone="text-emerald-600"
          />
          <DiffList
            title="Sai"
            flags={diff.removed}
            testId="profile-diff-removed"
            tone="text-red-500"
          />
        </section>
      )}
      {changed && (
        <p role="status" className="text-sm font-bold text-amber-600">
          {SESSIONS_ENDED_NOTICE}
        </p>
      )}
    </div>
  )
}
