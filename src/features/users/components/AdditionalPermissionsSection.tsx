import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Ban, Clock, ShieldCheck } from 'lucide-react'
import { Dialog } from '../../../components/common/Dialog'
import { notify } from '../../../components/@core/CustomToast'
import { ApiError } from '../../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { normalizeError } from '../../../lib/errors'
import { queryKeys } from '../../../lib/query/query-keys'
import type { PermissionName } from '../../auth/permissions/permission-catalog'
import { usePermissionPresentation } from '../../auth/hooks/use-permission-presentation'
import { PermissionChannelBadge } from '../../profiles/components/PermissionChannelBadge'
import { PermissionGroups } from '../../profiles/components/PermissionGroups'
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
}

const MAX_REASON = 200

const buttonBase =
  'flex cursor-pointer items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50'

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
}: AdditionalPermissionsSectionProps) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState<{
    permission: PermissionName
    label: string
    lapsed: boolean
  } | null>(null)
  const [reason, setReason] = useState('')

  const grantsQuery = useLiveGrants(userId)
  const rows = useMemo(() => grantsQuery.data ?? [], [grantsQuery.data])
  const presentation = usePermissionPresentation()
  // PP-473: as concessões em grupos, como no seletor (ordem da API, "Outras" no fim).
  // Cada linha vai para o grupo da sua permissão, na ordem em que a API a
  // mandou (sem categorias, a lista fica exatamente como veio).
  const groups = presentation.group([...new Set(rows.map((grant) => grant.permission))])
  const groupOf = new Map(groups.flatMap((group) => group.names.map((name) => [name, group.key])))
  const rowsByGroup = new Map<string, { grant: PermissionGrant; index: number }[]>()
  rows.forEach((grant, index) => {
    // Toda permissão tem grupo; se um dia faltar, a linha vai para o último
    // (nunca some com o botão de revogar).
    const key = groupOf.get(grant.permission) ?? groups.at(-1)?.key ?? ''
    const bucket = rowsByGroup.get(key)
    if (bucket) bucket.push({ grant, index })
    else rowsByGroup.set(key, [{ grant, index }])
  })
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
      <div>
        <h2 className="text-lg font-semibold uppercase tracking-tighter text-text-base">
          Permissões adicionais
        </h2>
        <p className="mt-1 text-sm font-medium text-text-muted">
          O perfil define as permissões do usuário. Aqui ficam as que ele recebe além do perfil, com
          a validade de cada uma.
        </p>
      </div>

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
              className="text-xs font-bold underline"
            >
              Tentar de novo
            </button>
          </div>
        )}
        <PermissionGroups groups={groups}>
          {(group) => (
            <div className="space-y-3">
              {(rowsByGroup.get(group.key) ?? []).map(({ grant, index }) => (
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
          )}
        </PermissionGroups>
        {grantsQuery.isSuccess && rows.length === 0 && (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm font-medium text-text-muted">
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

  return (
    <div
      data-testid="additional-row"
      data-status={status}
      className={`flex flex-col gap-3 rounded-2xl border p-4 min-w-0 md:flex-row md:items-center md:justify-between ${
        expired
          ? 'border-border bg-input/20 text-text-muted opacity-75'
          : 'border-emerald-500/20 bg-emerald-500/[0.02]'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div
          className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl ${
            expired ? 'bg-input text-text-muted' : 'bg-emerald-500/10 text-emerald-600'
          }`}
        >
          {expired ? <Clock size={18} /> : <ShieldCheck size={18} />}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="break-words text-sm font-bold text-text-base">{label}</h4>
            {channel && <PermissionChannelBadge channel={channel} />}
            {grant.coveredByProfile && (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                Coberta pelo perfil
              </span>
            )}
          </div>
          <p className="mt-1 text-xs font-semibold text-text-muted">{validity}</p>
          {origin && <p className="mt-0.5 text-xs text-text-muted">{origin}</p>}
          {first && <p className="mt-0.5 text-xs text-text-muted">{first}</p>}
          {grant.coveredByProfile && (
            <p className="mt-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
              {canRevoke && status === 'ACTIVE'
                ? 'O perfil atual já dá esta permissão; a concessão pode ser revogada para limpar a lista.'
                : 'O perfil atual já dá esta permissão; a concessão é redundante.'}
            </p>
          )}
        </div>
      </div>
      {canRevoke && status !== 'REVOKED' && (
        <button
          type="button"
          aria-label={`Revogar ${label}`}
          disabled={busy}
          onClick={() => onRevoke(label)}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-bold text-text-muted transition-all hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 disabled:opacity-50"
        >
          <Ban size={14} /> Revogar
        </button>
      )}
    </div>
  )
}
