import { useId, useState } from 'react'
import { Check, ChevronDown, Shield } from 'lucide-react'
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
  /** Define se a lista de permissões do perfil começa expandida (padrão: true). */
  defaultPermissionsOpen?: boolean
}

const RESTRICTED_REASON =
  'Perfis restritos incluem administração de empresa. Só a Pagana pode atribuir esses perfis.'
export const SESSIONS_ENDED_NOTICE = 'As sessões deste usuário serão encerradas ao salvar.'

function PermissionRow({ flag }: { flag: PermissionName }) {
  const { labelOf, channelOf } = usePermissionPresentation()
  const channel = channelOf(flag)
  return (
    <li className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-card/50 px-3 py-2 text-xs font-medium text-text-base">
      <span className="flex min-w-0 items-center gap-2">
        <Check size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span className="min-w-0 break-words">{labelOf(flag)}</span>
      </span>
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
  defaultPermissionsOpen = true,
}: ProfilePickerProps) {
  const reasonId = useId()
  const [permissionsOpen, setPermissionsOpen] = useState(defaultPermissionsOpen)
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

  const selectedGroups =
    selected?.permissions && selected.permissions.length > 0
      ? presentation.group(selected.permissions)
      : []

  return (
    <div className="space-y-4">
      <label className="block text-xs font-semibold text-text-muted">
        Perfil
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-describedby={hasLockedOption ? reasonId : undefined}
          className="mt-1.5 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base disabled:cursor-not-allowed disabled:opacity-45"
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
        <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
          <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-text-muted">
            {selected.name}
          </span>
          {selected.description && <span>{selected.description}</span>}
        </div>
      )}
      {selected && showPermissions && (
        <section
          aria-label="Permissões do perfil"
          className={`overflow-hidden rounded-2xl border bg-surface transition-colors ${
            permissionsOpen ? 'border-primary/35' : 'border-border hover:border-primary/30'
          }`}
        >
          <button
            type="button"
            aria-expanded={permissionsOpen}
            onClick={() => setPermissionsOpen((open) => !open)}
            className={`group flex w-full cursor-pointer flex-col gap-3 px-4 py-3.5 text-left transition-colors md:flex-row md:items-center md:justify-between ${
              permissionsOpen
                ? 'bg-primary/[0.05] hover:bg-primary/[0.08]'
                : 'bg-surface hover:bg-primary/[0.04]'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    permissionsOpen
                      ? 'bg-primary text-white'
                      : 'bg-primary/10 text-primary group-hover:bg-primary/15 dark:bg-primary/25 dark:text-purple-200'
                  }`}
                >
                  <Shield size={14} />
                </span>
                <h3 className="text-sm font-semibold text-text-base">Permissões do perfil</h3>
                {selected.permissions !== undefined && (
                  <span className="whitespace-nowrap rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary dark:border dark:border-purple-400/30 dark:bg-primary/25 dark:text-purple-200">
                    {selected.permissions.length}{' '}
                    {selected.permissions.length === 1 ? 'permissão' : 'permissões'}
                  </span>
                )}
              </div>
              {!permissionsOpen && selectedGroups.length > 0 && (
                <p className="mt-1.5 truncate text-xs text-text-muted md:pl-9">
                  {selectedGroups
                    .filter((g) => g.label)
                    .map((g) => `${g.label} (${g.names.length})`)
                    .join(' · ')}
                </p>
              )}
            </div>
            <span
              className={`inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors md:w-auto md:py-1.5 ${
                permissionsOpen
                  ? 'border-primary/35 bg-surface text-primary dark:border-purple-400/45 dark:bg-primary/25 dark:text-purple-100'
                  : 'border-primary/30 bg-primary/10 text-primary group-hover:bg-primary group-hover:text-white dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:group-hover:border-primary dark:group-hover:bg-primary dark:group-hover:text-white'
              }`}
            >
              {permissionsOpen ? 'Ocultar' : 'Ver permissões'}
              <ChevronDown
                size={14}
                className={`transition-transform duration-200 ${permissionsOpen ? 'rotate-180' : ''}`}
              />
            </span>
          </button>

          {permissionsOpen && (
            <div className="border-t border-border p-4">
              {selected.permissions === undefined ? (
                <p className="text-sm text-text-muted">
                  As permissões deste perfil não estão visíveis para o seu usuário.
                </p>
              ) : selected.permissions.length === 0 ? (
                <p className="text-sm text-text-muted">Este perfil não tem permissões.</p>
              ) : (
                <PermissionGroups groups={selectedGroups} className="space-y-4">
                  {(group) => (
                    <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {group.names.map((flag) => (
                        <PermissionRow key={flag} flag={flag} />
                      ))}
                    </ul>
                  )}
                </PermissionGroups>
              )}
            </div>
          )}
        </section>
      )}
      {diff && (diff.added.length > 0 || diff.removed.length > 0) && (
        <section
          aria-label="O que muda com a troca de perfil"
          className="grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2"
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
        <p role="status" className="text-sm font-semibold text-amber-600">
          {SESSIONS_ENDED_NOTICE}
        </p>
      )}
    </div>
  )
}
