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
  ShieldOff,
  Smartphone,
  Trash2,
} from 'lucide-react'
import { grantUserPermissions, revokeUserPermission } from '../api/user-access-api'
import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'
import type { PermissionName } from '../../auth/permissions/permission-catalog'
import { usePermissionPresentation } from '../../auth/hooks/use-permission-presentation'
import { PERMISSION_CHANNEL_LABEL } from '../../profiles/permission-channel'
import { additionalGrantErrorMessages, revokeGrantErrorMessages } from '../grant-errors'
import { normalizeError } from '../../../lib/errors'
import { getGrantStatus } from './grant-status'
import type { PermissionGrant } from '../types/user.types'
import { listAllUserGrants } from '../live-grants'
import { userGrantsKey } from '../user-grants'
import { queryKeys } from '../../../lib/query/query-keys'
import { notify } from '../../../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'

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
  /** Catálogo para "conceder permissão avulsa" — só lido quando variant === 'manage'. */
  permissionOptions: { name: PermissionFlag; label: string }[]
  /**
   * Revisão final (PP-287): a spec original só dava a conta de parceiro
   * "aplicar perfil salvo" + a lista — "conceder permissão avulsa" era
   * exclusiva do GAV (Plano B). A Tarefa 7 foi além do escopo e ligou o
   * cartão de avulsa também aqui; o dono decidiu reverter. `false` esconde
   * o cartão "Conceder permissão avulsa" por completo quando
   * `variant === 'manage'`. Sem efeito em `variant === 'history'` (nenhum
   * cartão aparece lá de qualquer forma). O Plano B (GavUserPage, futuro)
   * passa `true`.
   *
   * O cartão "Aplicar perfil" saiu na sincronização com a main (T27): desde o
   * PP-367 o perfil governa o usuário e `POST /users/:id/grants/profile`
   * responde 410. A lista e a revogação continuam (PP-362/PP-384).
   */
  allowIndividualGrant: boolean
}

/**
 * De onde veio a concessão, como em UserGrantsHistory e `grantOriginText`.
 * Desde o PP-362/PP-503 `grantedVia` guarda `manual` ou `request:<id>`, nunca
 * um nome de perfil, e quem diz a origem é `origin`. `legacy` não tem origem
 * confiável (`user.types.ts`: pode ser um nome de perfil antigo ou um
 * `request:` que a API não reconhece): sem selo, e o id do pedido nunca
 * aparece. Só a API antiga, sem `origin`, cai no `grantedVia` de antes, que
 * era o nome do perfil.
 */
function originLabel(grant: PermissionGrant): string | null {
  if (grant.origin?.kind === 'manual') return 'Concessão manual'
  if (grant.origin?.kind === 'request') return 'Por pedido aprovado'
  if (grant.origin) return null
  return grant.grantedVia ? `Perfil: ${grant.grantedVia}` : 'Individual'
}

function toIsoExpiresAt(value: string): string | undefined {
  if (!value.trim()) return undefined
  const date = new Date(value)
  return isNaN(date.getTime()) ? undefined : date.toISOString()
}

/**
 * Concessões de permissão de UM usuário (PP-287) — extraído da GavUserPage,
 * que já tinha isto pronto. `variant: 'manage'` conceder/revoga; `'history'`
 * só mostra a lista completa (ativas, expiradas e revogadas), sem ações. A
 * revogação é lógica (PP-384): a linha fica, como "Revogada".
 */
export function UserGrantsPanel({
  userId,
  isEditingSelf,
  isPagana,
  variant,
  permissionOptions,
  allowIndividualGrant,
}: UserGrantsPanelProps) {
  const queryClient = useQueryClient()
  // Rótulo e canal vêm do catálogo da API (PP-473), como no resto da tela de
  // usuário: o mapa local `permission-presentation.ts` saiu com o catálogo v2.
  const { labelOf, namedLabelOf, channelOf } = usePermissionPresentation()
  const [permissionGrantFlag, setPermissionGrantFlag] = useState<PermissionFlag | ''>('')
  const [permissionGrantExpiresAt, setPermissionGrantExpiresAt] = useState('')

  const grantsQuery = useQuery({
    // Sob a raiz `userGrantsKey` (sync T27): é a chave que tudo que veio da
    // main invalida (ConvertUserButton, adicionais, troca de perfil).
    queryKey: [...userGrantsKey(userId), 'panel', variant],
    // Todas as páginas (a API devolve 50 por padrão, até 200): o painel não
    // pagina, e uma conta com histórico longo perdia concessões vigentes
    // além da 1ª página. Em `manage`, só as vigentes (`status=ACTIVE`).
    queryFn: async () => ({
      items: await listAllUserGrants(userId, variant === 'manage' ? 'ACTIVE' : undefined),
    }),
  })

  const invalidateGrants = async () => {
    await queryClient.invalidateQueries({ queryKey: userGrantsKey(userId) })
    await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId) })
  }

  const grantPermissionMutation = useMutation({
    mutationFn: () =>
      grantUserPermissions(userId, {
        // O botão só habilita com uma permissão escolhida (`!permissionGrantFlag`).
        permissions: permissionGrantFlag ? [permissionGrantFlag] : [],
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
            // O 409 traz `permissions`: a mensagem nomeia quais (PP-473).
            ...additionalGrantErrorMessages(error, namedLabelOf),
          },
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Revise a permissão e tente novamente.',
        }),
      )
    },
  })

  const revokePermissionMutation = useMutation({
    mutationFn: (permission: PermissionName) => revokeUserPermission(userId, permission),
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
            ...revokeGrantErrorMessages(error, namedLabelOf),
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
        <h2 className="text-lg font-semibold uppercase tracking-tighter text-text-base">Concessões</h2>
        <p className="mt-3 text-sm font-medium text-text-muted">
          As próprias concessões não podem ser alteradas nesta tela. Peça a outro administrador.
        </p>
      </section>
    )
  }

  const grants = grantsQuery.data?.items ?? []
  // O servidor já filtra `status=ACTIVE` em manage; o filtro local só pega
  // resposta de API antiga, que ignora o filtro, e o `effective === false`.
  const visible =
    variant === 'manage'
      ? grants.filter((grant) => getGrantStatus(grant).status === 'active')
      : grants

  return (
    <section className="rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-sm min-w-0">
      <h2 className="text-lg font-semibold uppercase tracking-tighter text-text-base">
        {variant === 'manage' ? 'Concessões' : 'Histórico de concessões'}
      </h2>

      {variant === 'manage' && allowIndividualGrant && (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-input/25 p-5">
            <div>
              <h3 className="text-sm font-semibold text-text-base">Conceder permissão avulsa</h3>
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
        </div>
      )}

      <div className="mt-8 space-y-3">
        {visible.map((grant, index) => {
          const { status, label: statusLabel, dateText } = getGrantStatus(grant)
          const label = labelOf(grant.permission)
          const origin = originLabel(grant)
          // Catálogo primeiro, canal da concessão depois (a mesma regra de
          // `permissionChannel`); sem nenhum dos dois, sem selo — nunca um
          // "os dois" inventado (como em UserGrantsHistory).
          const channel = channelOf(grant.permission, grant.channel)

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
                  ) : status === 'revoked' ? (
                    <ShieldOff size={18} />
                  ) : (
                    <ShieldAlert size={18} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold text-text-base text-sm sm:text-base truncate">
                      {label}
                    </h4>
                    <span className="font-mono text-[11px] text-text-muted/80">
                      {grant.permission}
                    </span>
                  </div>
                  {(channel || origin) && (
                    <div
                      data-testid="grant-chips"
                      className="mt-2.5 flex flex-wrap items-center gap-2"
                    >
                      {channel && (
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
                      )}
                      {origin && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted">
                          {origin}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 shrink-0">
                <div className="flex flex-col items-end gap-1">
                  <span className="text-xs font-semibold">{statusLabel}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
                    <Calendar size={12} /> {dateText}
                  </span>
                </div>
                {variant === 'manage' && isPagana && status === 'active' && (
                  <button
                    type="button"
                    aria-label={`Remover ${label}`}
                    disabled={revokePermissionMutation.isPending}
                    onClick={() => revokePermissionMutation.mutate(grant.permission)}
                    className="flex size-9 items-center justify-center rounded-xl border border-border"
                    title={`Remover ${label}`}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          )
        })}
        {grantsQuery.isError && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-4 text-sm font-medium text-red-600 dark:text-red-400 sm:flex-row sm:items-center sm:justify-between"
          >
            <span>{normalizeError(grantsQuery.error).message}</span>
            <button
              type="button"
              onClick={() => void grantsQuery.refetch()}
              className="text-xs font-bold underline"
            >
              Tentar de novo
            </button>
          </div>
        )}
        {grantsQuery.isSuccess && visible.length === 0 && (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-sm font-medium text-text-muted text-center">
            {variant === 'manage'
              ? allowIndividualGrant
                ? 'Nenhuma concessão ativa. Adicione uma permissão avulsa.'
                : 'Nenhuma concessão ativa.'
              : 'Nenhuma concessão registrada.'}
          </div>
        )}
      </div>
    </section>
  )
}
