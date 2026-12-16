import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Ban,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Search,
  ShieldCheck,
} from 'lucide-react'
import { Dialog } from '../../../components/common/Dialog'
import { notify } from '../../../components/@core/CustomToast'
import { ApiError } from '../../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { normalizeError } from '../../../lib/errors'
import { queryKeys } from '../../../lib/query/query-keys'
import type { PermissionName } from '../../auth/permissions/permission-catalog'
import { usePermissionPresentation } from '../../auth/hooks/use-permission-presentation'
import { PermissionChannelBadge } from '../../profiles/components/PermissionChannelBadge'
import { revokeUserPermission } from '../api/user-access-api'
import type { PermissionGrant } from '../types/user.types'
import { revokeGrantErrorMessages } from '../grant-errors'
import { firstGrantedText, formatGrantDate, grantOriginText } from '../grant-display'
import { grantStatusOf, userGrantsKey } from '../user-grants'
import { additionalGrantsKey, listLiveGrants, useLiveGrants } from '../live-grants'
import { AddAdditionalPermissionForm } from './AddAdditionalPermissionForm'

interface AdditionalPermissionsSectionProps {
  userId: string
  /** Nome da conta, para o texto da confirmação. */
  userName?: string
  /** As permissões do perfil atual da conta (o que não se pode adicionar). */
  profileFlags: readonly PermissionName[]
  /** Revogar é do superadmin Pagana, e nunca sobre a própria conta. */
  canRevoke: boolean
  /** Falso na própria conta: o acesso próprio não se altera nesta tela. */
  canAdd?: boolean
  isPagana: boolean
  /** Define se o formulário "Adicionar permissão" começa aberto (padrão: true). */
  defaultAddOpen?: boolean
}

const MAX_REASON = 200

const buttonBase =
  'flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-45'

/**
 * PP-370 — "Permissões adicionais" de uma conta da central: o que ela tem ALÉM
 * do perfil, com validade e origem. O efetivo é perfil ∪ adicionais ativas; a
 * revogação (só da Pagana) vai para a auditoria com um motivo opcional.
 * Revogadas ficam no histórico, não aqui.
 */
export function AdditionalPermissionsSection({
  userId,
  userName,
  profileFlags,
  canRevoke,
  canAdd = true,
  isPagana,
  defaultAddOpen = true,
}: AdditionalPermissionsSectionProps) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState<{
    permission: PermissionName
    label: string
    lapsed: boolean
  } | null>(null)
  const [reason, setReason] = useState('')
  const [search, setSearch] = useState('')
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})

  const grantsQuery = useLiveGrants(userId)
  const rows = useMemo(() => grantsQuery.data ?? [], [grantsQuery.data])
  const presentation = usePermissionPresentation()
  const normalizedSearch = search.trim().toLowerCase()
  const filteredRows = useMemo(() => {
    if (!normalizedSearch) return rows
    return rows.filter((grant) => {
      const label = (presentation.namedLabelOf(grant.permission) ?? grant.permission).toLowerCase()
      return label.includes(normalizedSearch) || grant.permission.toLowerCase().includes(normalizedSearch)
    })
  }, [rows, normalizedSearch, presentation])

  // PP-473: as concessões em grupos, como no seletor (ordem da API, "Outras" no fim).
  // Cada linha vai para o grupo da sua permissão, na ordem em que a API a
  // mandou (sem categorias, a lista fica exatamente como veio).
  const groups = presentation.group([...new Set(filteredRows.map((grant) => grant.permission))])
  const groupOf = new Map(groups.flatMap((group) => group.names.map((name) => [name, group.key])))
  const rowsByGroup = new Map<string, { grant: PermissionGrant; index: number }[]>()
  filteredRows.forEach((grant, index) => {
    // Toda permissão tem grupo; se um dia faltar, a linha vai para o último
    // (nunca some com o botão de revogar).
    const key = groupOf.get(grant.permission) ?? groups.at(-1)?.key ?? ''
    const bucket = rowsByGroup.get(key)
    if (bucket) bucket.push({ grant, index })
    else rowsByGroup.set(key, [{ grant, index }])
  })
  const activeCount = useMemo(
    () => rows.filter((grant) => grantStatusOf(grant) === 'ACTIVE').length,
    [rows],
  )
  const expiredCount = rows.length - activeCount
  const coveredCount = useMemo(
    () => rows.filter((grant) => grant.coveredByProfile).length,
    [rows],
  )
  const toggleGroup = (key: string) =>
    setCollapsedGroups((current) => ({ ...current, [key]: !current[key] }))
  const allCollapsed =
    groups.length > 0 && groups.every((group) => Boolean(collapsedGroups[group.key]))
  const toggleAllGroups = () => {
    const nextValue = !allCollapsed
    setCollapsedGroups(Object.fromEntries(groups.map((group) => [group.key, nextValue])))
  }
  // Estável entre renders: o formulário memoriza o que já é tido sobre ela.
  const activeGrants = useMemo(
    () =>
      rows
        .filter((grant) => grantStatusOf(grant) === 'ACTIVE')
        .map((grant) => ({ permission: grant.permission, expiresAt: grant.expiresAt })),
    [rows],
  )

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: userGrantsKey(userId) })
    await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId) })
  }

  const close = () => {
    setConfirming(null)
    setReason('')
  }

  /**
   * O 404 da revogação não tem `code` na API e vale para duas coisas: a conta
   * fora do alcance ou nenhuma concessão não revogada daquela permissão. Só a
   * releitura separa: a permissão sumiu das vivas (ACTIVE+EXPIRED, o que a API
   * revoga) quer dizer que outra aba ou outro administrador já revogou.
   */
  const alreadyRevoked = async (permission: PermissionName): Promise<boolean> => {
    try {
      const live = await queryClient.fetchQuery({
        queryKey: additionalGrantsKey(userId),
        queryFn: () => listLiveGrants(userId),
        staleTime: 0,
      })
      return !live.some((grant) => grant.permission === permission)
    } catch {
      return false
    }
  }

  const revoke = useMutation({
    // `lapsed` viaja na variável: o diálogo (e o `confirming`) fecha antes do toast.
    mutationFn: ({ permission }: { permission: PermissionName; lapsed: boolean }) =>
      revokeUserPermission(userId, permission, reason.trim() || undefined),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (_data, { lapsed }) => {
      close()
      // A API encerra as sessões em toda revogação, vencida ou não
      // (`bumpTokenVersion` no `revoke`): o aviso diz o mesmo nos dois casos.
      notify.success(
        'Permissão revogada',
        lapsed
          ? 'A concessão vencida saiu da lista e fica registrada como revogada no histórico, e as sessões do usuário foram encerradas.'
          : 'A concessão fica registrada como revogada no histórico, e as sessões do usuário foram encerradas.',
      )
      await refresh()
    },
    onError: async (error, { permission }) => {
      close()
      if (error instanceof ApiError && error.status === 404 && (await alreadyRevoked(permission))) {
        notify.info('Concessão já revogada', normalizeError(error).message)
        // A seção já releu as vigentes; o histórico paginado e a conta, não.
        await refresh()
        return
      }
      notify.error(
        'Não foi possível revogar a permissão',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            ...revokeGrantErrorMessages(error, presentation.namedLabelOf),
          },
          byStatus: {
            403: 'Seu usuário não tem permissão para revogar concessões.',
            404: 'Não encontramos este usuário ou esta concessão. Atualize a página e tente de novo.',
          },
          fallback: 'Revise a concessão e tente novamente.',
        }),
      )
    },
  })

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold uppercase tracking-tighter text-text-base">
            Permissões adicionais
          </h2>
          <p className="mt-1 text-sm font-medium text-text-muted">
            O perfil define as permissões do usuário. Aqui ficam as que ele recebe além do perfil, com
            a validade de cada uma.
          </p>
        </div>
        {rows.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {activeCount > 0 && (
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                {activeCount} {activeCount === 1 ? 'ativa' : 'ativas'}
              </span>
            )}
            {expiredCount > 0 && (
              <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-text-muted">
                {expiredCount} {expiredCount === 1 ? 'vencida' : 'vencidas'}
              </span>
            )}
            {coveredCount > 0 && (
              <span
                className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400"
                title="O perfil atual já dá estas permissões; elas podem ser revogadas para limpar a lista."
              >
                {coveredCount} {coveredCount === 1 ? 'redundante' : 'redundantes'}
              </span>
            )}
          </div>
        )}
      </div>

      {rows.length > 6 && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-xs">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filtrar permissões adicionais..."
              aria-label="Filtrar permissões adicionais"
              className="h-9 w-full rounded-xl border border-border bg-input pl-8 pr-3 text-xs text-text-base placeholder:text-text-muted focus:border-primary focus:outline-none"
            />
          </div>
          {groups.length > 1 && (
            <button
              type="button"
              onClick={toggleAllGroups}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:hover:border-primary dark:hover:bg-primary dark:hover:text-white"
            >
              {allCollapsed ? <ChevronsUpDown size={14} /> : <ChevronsDownUp size={14} />}
              {allCollapsed ? 'Expandir grupos' : 'Recolher grupos'}
            </button>
          )}
        </div>
      )}

      <div className="mt-4 space-y-3" aria-busy={grantsQuery.isFetching}>
        {grantsQuery.isError && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-4 text-sm font-medium text-red-600 dark:text-red-400 sm:flex-row sm:items-center sm:justify-between"
          >
            <span>{normalizeError(grantsQuery.error).message}</span>
            <button
              type="button"
              onClick={() => void grantsQuery.refetch()}
              className="text-xs font-semibold underline"
            >
              Tentar de novo
            </button>
          </div>
        )}

        {groups.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-border">
            {groups.map((group) => {
              const groupRows = rowsByGroup.get(group.key) ?? []
              const isCollapsed = Boolean(collapsedGroups[group.key])
              const content = (
                <div className="divide-y divide-border/60">
                  {groupRows.map(({ grant, index }) => (
                    <AdditionalRow
                      key={grant.id ?? `${grant.permission}:${index}`}
                      grant={grant}
                      canRevoke={canRevoke}
                      busy={revoke.isPending}
                      onRevoke={(label) =>
                        setConfirming({
                          permission: grant.permission,
                          label,
                          lapsed: grantStatusOf(grant) === 'EXPIRED',
                        })
                      }
                    />
                  ))}
                </div>
              )

              if (group.label === null) {
                return <div key={group.key}>{content}</div>
              }

              return (
                <section
                  key={group.key}
                  aria-label={group.label}
                  data-testid="permission-group"
                >
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleGroup(group.key)}
                    title={group.description}
                    className={`group flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors ${
                      isCollapsed
                        ? 'bg-card hover:bg-primary/[0.06] dark:hover:bg-primary/15'
                        : 'bg-primary/[0.06] hover:bg-primary/[0.09] dark:bg-primary/15 dark:hover:bg-primary/20'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-base">
                      <ChevronRight
                        size={14}
                        className={`shrink-0 transition-transform duration-150 ${
                          isCollapsed
                            ? 'text-text-muted group-hover:text-primary dark:group-hover:text-purple-200'
                            : 'rotate-90 text-primary dark:text-purple-200'
                        }`}
                      />
                      {group.label}
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          isCollapsed
                            ? 'border-border bg-surface text-text-muted'
                            : 'border-primary/25 bg-surface text-primary dark:border-purple-400/35 dark:bg-primary/25 dark:text-purple-100'
                        }`}
                      >
                        {groupRows.length}
                      </span>
                    </span>
                    <span
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                        isCollapsed
                          ? 'border-border bg-surface text-text-muted group-hover:border-primary/35 group-hover:text-primary dark:group-hover:border-purple-400/40 dark:group-hover:bg-primary/25 dark:group-hover:text-purple-100'
                          : 'border-primary/25 bg-surface text-primary dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100'
                      }`}
                    >
                      {isCollapsed ? 'Expandir' : 'Recolher'}
                    </span>
                  </button>
                  {!isCollapsed && content}
                </section>
              )
            })}
          </div>
        )}

        {grantsQuery.isSuccess && rows.length > 0 && filteredRows.length === 0 && (
          <div className="rounded-xl border border-dashed border-border bg-surface px-4 py-5 text-center text-xs font-medium text-text-muted">
            Nenhuma permissão encontrada para “{search.trim()}”.
          </div>
        )}

        {grantsQuery.isSuccess && rows.length === 0 && (
          <div className="rounded-xl border border-dashed border-border bg-surface px-4 py-6 text-center text-sm font-medium text-text-muted">
            Nenhuma permissão adicional.
          </div>
        )}
      </div>

      {canAdd && (
        <AddAdditionalPermissionForm
          userId={userId}
          profileFlags={profileFlags}
          activeGrants={activeGrants}
          isPagana={isPagana}
          defaultOpen={defaultAddOpen}
        />
      )}

      {confirming && (
        <Dialog
          title="Revogar permissão adicional"
          dismissible={!revoke.isPending}
          onClose={close}
          actions={
            <>
              <button
                type="button"
                className={`${buttonBase} border border-border`}
                disabled={revoke.isPending}
                onClick={close}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={`${buttonBase} bg-red-600 text-white`}
                disabled={revoke.isPending}
                onClick={() =>
                  revoke.mutate({
                    permission: confirming.permission,
                    lapsed: confirming.lapsed,
                  })
                }
              >
                {revoke.isPending ? 'Revogando...' : 'Revogar'}
              </button>
            </>
          }
        >
          <p>
            Revogar <strong className="text-text-base">{confirming.label}</strong>
            {userName ? (
              <>
                {' '}
                de <strong className="text-text-base">{userName}</strong>
              </>
            ) : null}
            ?
          </p>
          {confirming.lapsed ? (
            <p className="mt-3">
              Esta permissão já venceu e não vale mais. Revogar a tira da lista e{' '}
              <strong className="text-text-base">desconecta o usuário de todas as sessões</strong>{' '}
              (Web e App).
            </p>
          ) : (
            <ul className="mt-3 list-disc space-y-2 pl-5">
              <li>
                <strong className="text-text-base">
                  O usuário será desconectado de todas as sessões
                </strong>{' '}
                (Web e App) e precisará entrar de novo.
              </li>
              <li>A concessão fica registrada como revogada no histórico.</li>
            </ul>
          )}
          <label className="mt-4 block text-xs font-bold text-text-muted">
            Motivo (opcional)
            <textarea
              aria-label="Motivo (opcional)"
              value={reason}
              maxLength={MAX_REASON}
              rows={2}
              onChange={(event) => setReason(event.target.value)}
              className="mt-1 w-full min-w-0 rounded-xl border border-border bg-input px-3 py-2 text-sm font-normal text-text-base"
            />
            <span className="mt-1 block text-[11px] font-medium text-text-muted">
              {`${reason.length}/${MAX_REASON} — fica na trilha de auditoria.`}
            </span>
          </label>
        </Dialog>
      )}
    </div>
  )
}

function AdditionalRow({
  grant,
  canRevoke,
  busy,
  onRevoke,
}: {
  grant: PermissionGrant
  canRevoke: boolean
  busy: boolean
  onRevoke: (label: string) => void
}) {
  const status = grantStatusOf(grant)
  const expired = status === 'EXPIRED'
  const { namedLabelOf, channelOf } = usePermissionPresentation()
  // Sem nada que a nomeie (catálogo carregando ou fora dele), nunca o código cru.
  const label = namedLabelOf(grant.permission) ?? 'Permissão do sistema'
  const channel = channelOf(grant.permission, grant.channel)
  const expiresAt = formatGrantDate(grant.expiresAt)
  const origin = grantOriginText(grant)
  const first = firstGrantedText(grant)
  const validity = expired
    ? expiresAt
      ? `Vencida em ${expiresAt}`
      : 'Vencida'
    : expiresAt
      ? `Válida até ${expiresAt}`
      : 'Sem prazo'

  const coveredNote =
    canRevoke && status === 'ACTIVE'
      ? 'O perfil atual já dá esta permissão; a concessão pode ser revogada para limpar a lista.'
      : 'O perfil atual já dá esta permissão; a concessão é redundante.'

  return (
    <div
      data-testid="additional-row"
      data-status={status}
      className={`flex flex-col gap-2.5 px-4 py-2.5 min-w-0 transition-colors sm:flex-row sm:items-center sm:justify-between ${
        expired ? 'bg-card/30 text-text-muted opacity-75' : 'hover:bg-card/30'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <div
          className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg ${
            expired
              ? 'bg-input text-text-muted'
              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {expired ? <Clock size={14} /> : <ShieldCheck size={14} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h4 className="break-words text-[13px] font-semibold text-text-base">{label}</h4>
            {channel && <PermissionChannelBadge channel={channel} />}
            {grant.coveredByProfile && (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                Coberta pelo perfil
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-text-muted">
            <span className="font-medium">{validity}</span>
            {origin && (
              <>
                <span aria-hidden="true">·</span>
                <span>{origin}</span>
              </>
            )}
            {first && (
              <>
                <span aria-hidden="true">·</span>
                <span>{first}</span>
              </>
            )}
          </div>
          {grant.coveredByProfile && <p className="sr-only">{coveredNote}</p>}
        </div>
      </div>
      {canRevoke && status !== 'REVOKED' && (
        <button
          type="button"
          aria-label={`Revogar ${label}`}
          disabled={busy}
          onClick={() => onRevoke(label)}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-text-muted transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Ban size={13} /> Revogar
        </button>
      )}
    </div>
  )
}
