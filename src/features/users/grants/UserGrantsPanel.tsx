import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Calendar,
  Clock,
  Layers,
  Monitor,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react'
import { grantUserProfile } from '../api/users-api'
import { grantUserPermissions, listUserGrants, revokeUserPermission } from '../api/user-access-api'
import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'
import {
  PERMISSION_CHANNEL_LABEL,
  PERMISSION_PRESENTATION,
} from '../../profiles/permission-presentation'
import { getGrantStatus } from './grant-status'
import { queryKeys } from '../../../lib/query/query-keys'
import { notify } from '../../../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { USER_ACCESS_STATUS_MESSAGES } from '../user-errors'

const USER_WRITE_STATUS_MESSAGES = {
  409: 'Já existe outro usuário com os dados informados.',
  400: 'Revise os dados informados.',
  403: 'Seu usuário não tem permissão para gerenciar este usuário.',
  404: 'Este usuário não existe mais ou está fora do seu escopo.',
} as const

export interface UserGrantsPanelProps {
  userId: string
  isEditingSelf: boolean
  isPagana: boolean
  variant: 'manage' | 'history'
  /** Só lido quando variant === 'manage'. */
  applyProfile:
    | { mode: 'currentRole'; roleId: string }
    | { mode: 'picker'; profiles: { id: string; label: string }[] }
  /** Catálogo para "conceder permissão avulsa" — só lido quando variant === 'manage'. */
  permissionOptions: { name: PermissionFlag; label: string }[]
  /**
   * Revisão final (PP-287): a spec original só dava a conta de parceiro
   * "aplicar perfil salvo" + a lista — "conceder permissão avulsa" era
   * exclusiva do GAV (Plano B). A Tarefa 7 foi além do escopo e ligou o
   * cartão de avulsa também aqui; o dono decidiu reverter. `false` esconde
   * o cartão "Conceder permissão avulsa" por completo quando
   * `variant === 'manage'` (o cartão "Aplicar perfil" não é afetado). Sem
   * efeito em `variant === 'history'` (nenhum cartão aparece lá de qualquer
   * forma). O Plano B (GavUserPage, futuro) passa `true`.
   */
  allowIndividualGrant: boolean
}

function toIsoExpiresAt(value: string): string | undefined {
  if (!value.trim()) return undefined
  const date = new Date(value)
  return isNaN(date.getTime()) ? undefined : date.toISOString()
}

/**
 * Concessões de permissão de UM usuário (PP-287) — extraído da GavUserPage,
 * que já tinha isto pronto. `variant: 'manage'` conceder/revoga; `'history'`
 * só mostra a lista completa (ativas+inativas+expiradas), sem ações — não é
 * audit log de verdade (revogar apaga a linha; ver spec).
 */
export function UserGrantsPanel({
  userId,
  isEditingSelf,
  isPagana,
  variant,
  applyProfile,
  permissionOptions,
  allowIndividualGrant,
}: UserGrantsPanelProps) {
  const queryClient = useQueryClient()
  const [profileGrantId, setProfileGrantId] = useState(
    applyProfile.mode === 'picker' ? '' : applyProfile.roleId,
  )
  const [profileGrantExpiresAt, setProfileGrantExpiresAt] = useState('')
  const [permissionGrantFlag, setPermissionGrantFlag] = useState<PermissionFlag | ''>('')
  const [permissionGrantExpiresAt, setPermissionGrantExpiresAt] = useState('')

  const grantsQuery = useQuery({
    queryKey: queryKeys.users.grants(userId),
    queryFn: () => listUserGrants(userId),
  })

  const invalidateGrants = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.users.grants(userId) })
    await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId) })
  }

  const grantProfileMutation = useMutation({
    mutationFn: () =>
      grantUserProfile(
        userId,
        applyProfile.mode === 'currentRole' ? applyProfile.roleId : profileGrantId,
        toIsoExpiresAt(profileGrantExpiresAt),
      ),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      setProfileGrantExpiresAt('')
      await invalidateGrants()
      notify.success('Perfil aplicado', 'As permissões do perfil foram concedidas ao usuário.')
    },
    onError: (error) => {
      notify.error(
        'Não foi possível aplicar o perfil',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PERMISSION_PREREQUISITE_MISSING:
              'Faltam permissões necessárias para aplicar este perfil.',
          },
          byStatus: {
            ...USER_ACCESS_STATUS_MESSAGES,
            409: 'Há um conflito de permissões. Revise as concessões do usuário.',
            400: 'O perfil não possui permissões válidas para aplicar.',
          },
          fallback: 'Não foi possível aplicar as permissões do perfil.',
        }),
      )
    },
  })

  const grantPermissionMutation = useMutation({
    mutationFn: () =>
      grantUserPermissions(userId, {
        permissions: permissionGrantFlag ? [permissionGrantFlag] : undefined,
        expiresAt: toIsoExpiresAt(permissionGrantExpiresAt),
      }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      setPermissionGrantFlag('')
      setPermissionGrantExpiresAt('')
      await invalidateGrants()
      notify.success('Permissão adicionada', 'A concessão foi registrada para o usuário.')
    },
    onError: (error) => {
      notify.error(
        'Não foi possível adicionar a permissão',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PERMISSION_PREREQUISITE_MISSING:
              'Esta permissão depende de outra concessão que ainda não está ativa.',
          },
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Revise a permissão e tente novamente.',
        }),
      )
    },
  })

  const revokePermissionMutation = useMutation({
    mutationFn: (permission: PermissionFlag) => revokeUserPermission(userId, permission),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      await invalidateGrants()
      notify.success('Permissão removida', 'A concessão foi removida do usuário.')
    },
    onError: (error) => {
      notify.error(
        'Não foi possível remover a permissão',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PERMISSION_REQUIRED_BY_GRANTED:
              'Esta permissão é pré-requisito de outra concessão ativa.',
          },
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Revise a concessão e tente novamente.',
        }),
      )
    },
  })

  if (isEditingSelf && variant === 'manage') {
    return (
      <section className="rounded-3xl border border-border bg-card p-8 shadow-sm">
        <h2 className="text-lg font-black uppercase tracking-tighter text-text-base">Concessões</h2>
        <p className="mt-3 text-sm font-medium text-text-muted">
          As próprias concessões não podem ser alteradas nesta tela. Peça a outro administrador.
        </p>
      </section>
    )
  }

  const grants = grantsQuery.data?.items ?? []
  const visible =
    variant === 'manage'
      ? grants.filter((grant) => getGrantStatus(grant).status === 'active')
      : grants

  return (
    <section className="rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-sm min-w-0">
      <h2 className="text-lg font-black uppercase tracking-tighter text-text-base">
        {variant === 'manage' ? 'Concessões' : 'Histórico de concessões'}
      </h2>

      {variant === 'manage' && (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-input/25 p-5">
            <div>
              <h3 className="text-sm font-black text-text-base">
                {applyProfile.mode === 'currentRole'
                  ? 'Aplicar o perfil salvo'
                  : 'Conceder por perfil'}
              </h3>
              {applyProfile.mode === 'picker' && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-bold text-text-muted">
                    Perfil para aplicar
                    <select
                      value={profileGrantId}
                      onChange={(event) => setProfileGrantId(event.target.value)}
                      className="mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
                      aria-label="Perfil para aplicar"
                    >
                      <option value="">Selecione um perfil</option>
                      {applyProfile.profiles.map((profile) => (
                        <option key={profile.id} value={profile.id}>
                          {profile.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-bold text-text-muted">
                    Expiração (opcional)
                    <input
                      type="datetime-local"
                      value={profileGrantExpiresAt}
                      onChange={(event) => setProfileGrantExpiresAt(event.target.value)}
                      className="mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
                      aria-label="Expiração do perfil"
                    />
                  </label>
                </div>
              )}
            </div>
            <div className="mt-4">
              <button
                type="button"
                disabled={
                  (applyProfile.mode === 'picker' && !profileGrantId) ||
                  grantProfileMutation.isPending
                }
                onClick={() => grantProfileMutation.mutate()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Plus size={16} />
                {applyProfile.mode === 'currentRole'
                  ? 'Aplicar concessões do perfil salvo'
                  : 'Conceder perfil'}
              </button>
            </div>
          </div>

          {allowIndividualGrant && (
            <div className="flex flex-col justify-between rounded-2xl border border-border bg-input/25 p-5">
              <div>
                <h3 className="text-sm font-black text-text-base">Conceder permissão avulsa</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-bold text-text-muted">
                    Permissão
                    <select
                      value={permissionGrantFlag}
                      onChange={(event) =>
                        setPermissionGrantFlag(event.target.value as PermissionFlag | '')
                      }
                      className="mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
                      aria-label="Permissão para adicionar"
                    >
                      <option value="">Selecione uma permissão</option>
                      {permissionOptions.map((permission) => (
                        <option key={permission.name} value={permission.name}>
                          {permission.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-bold text-text-muted">
                    Expiração (opcional)
                    <input
                      type="datetime-local"
                      value={permissionGrantExpiresAt}
                      onChange={(event) => setPermissionGrantExpiresAt(event.target.value)}
                      className="mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
                      aria-label="Expiração da permissão"
                    />
                  </label>
                </div>
              </div>
              <div className="mt-4">
                <button
                  type="button"
                  disabled={!permissionGrantFlag || grantPermissionMutation.isPending}
                  onClick={() => grantPermissionMutation.mutate()}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Plus size={16} /> Conceder permissão
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-8 space-y-3">
        {visible.map((grant, index) => {
          const { status, label: statusLabel, dateText } = getGrantStatus(grant)
          const presentation = PERMISSION_PRESENTATION[grant.permission] ?? {
            label: grant.permission,
            description: 'Permissão do sistema',
            channel: grant.channel ?? 'both',
          }
          const channel = grant.channel ?? presentation.channel ?? 'both'

          return (
            <div
              key={
                grant.id ?? `${grant.permission}:${grant.expiresAt}:${grant.grantedVia}:${index}`
              }
              className="flex flex-col gap-4 rounded-2xl border border-border p-4 sm:p-5 md:flex-row md:items-center md:justify-between"
            >
              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl">
                  {status === 'active' ? (
                    <ShieldCheck size={18} />
                  ) : status === 'expired' ? (
                    <Clock size={18} />
                  ) : (
                    <ShieldAlert size={18} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold text-text-base text-sm sm:text-base truncate">
                      {presentation.label}
                    </h4>
                    <span className="font-mono text-[11px] text-text-muted/80">
                      {grant.permission}
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted">
                      {channel === 'web' ? (
                        <Monitor size={12} />
                      ) : channel === 'app' ? (
                        <Smartphone size={12} />
                      ) : (
                        <Layers size={12} />
                      )}
                      {PERMISSION_CHANNEL_LABEL[channel]}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted">
                      {grant.grantedVia ? `Perfil: ${grant.grantedVia}` : 'Individual'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 shrink-0">
                <div className="flex flex-col items-end gap-1">
                  <span className="text-xs font-extrabold">{statusLabel}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
                    <Calendar size={12} /> {dateText}
                  </span>
                </div>
                {variant === 'manage' && isPagana && status === 'active' && (
                  <button
                    type="button"
                    aria-label={`Remover ${presentation.label}`}
                    disabled={revokePermissionMutation.isPending}
                    onClick={() => revokePermissionMutation.mutate(grant.permission)}
                    className="flex size-9 items-center justify-center rounded-xl border border-border"
                    title={`Remover ${presentation.label}`}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          )
        })}
        {grantsQuery.isSuccess && visible.length === 0 && (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-sm font-medium text-text-muted text-center">
            {variant === 'manage'
              ? 'Nenhuma concessão ativa. Aplique um perfil ou adicione uma permissão avulsa.'
              : 'Nenhuma concessão registrada.'}
          </div>
        )}
      </div>
    </section>
  )
}
