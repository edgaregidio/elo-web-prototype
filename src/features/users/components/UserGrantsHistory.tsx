import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Ban,
  Calendar,
  Clock,
  Layers,
  Monitor,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  UserRound,
} from 'lucide-react'
import { Dialog } from '../../../components/common/Dialog'
import { PaginationControl } from '../../../components/common/PaginationControl'
import { notify } from '../../../components/@core/CustomToast'
import { ApiError } from '../../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { normalizeError } from '../../../lib/errors'
import { queryKeys } from '../../../lib/query/query-keys'
import { usePermissionsCatalog } from '../../auth/hooks/use-permissions-catalog'
import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'
import {
  PERMISSION_CHANNEL_LABEL,
  PERMISSION_PRESENTATION,
} from '../../profiles/permission-presentation'
import { useUserLabel } from '../../sync-config/hooks/use-user-label'
import {
  listUserGrants,
  revokeUserPermission,
  type ListUserGrantsParams,
} from '../api/user-access-api'
import type { PermissionGrant, PermissionGrantStatus } from '../types/user.types'
import { GRANTS_PAGE_SIZE, dayStartIso, grantStatusOf, userGrantsKey } from '../user-grants'

/** `''` = todas as situações (o servidor devolve as três). */
type StatusFilter = PermissionGrantStatus | ''

const STATUS_FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'ACTIVE', label: 'Ativas' },
  { value: 'EXPIRED', label: 'Vencidas' },
  { value: 'REVOKED', label: 'Revogadas' },
  { value: '', label: 'Todas' },
]

const EMPTY_TEXT: Record<StatusFilter, string> = {
  ACTIVE: 'Nenhuma concessão ativa.',
  EXPIRED: 'Nenhuma concessão vencida.',
  REVOKED: 'Nenhuma concessão revogada.',
  '': 'Nenhuma concessão registrada.',
}

function formatDate(value: string | null | undefined): string | null {
  if (!value) return null
  const date = new Date(value)
  if (isNaN(date.getTime())) return null
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

const STATUS_STYLE: Record<
  PermissionGrantStatus,
  { label: string; card: string; icon: string; badge: string; dot: string }
> = {
  ACTIVE: {
    label: 'Ativa',
    card: 'border-emerald-500/20 bg-emerald-500/[0.02] hover:border-emerald-500/40 hover:bg-emerald-500/[0.04]',
    icon: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    badge: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30',
    dot: 'bg-emerald-500 animate-pulse',
  },
  EXPIRED: {
    label: 'Vencida',
    card: 'border-amber-500/20 bg-amber-500/[0.02] hover:border-amber-500/40',
    icon: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    badge: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30',
    dot: 'bg-amber-500',
  },
  REVOKED: {
    label: 'Revogada',
    card: 'border-red-500/20 bg-red-500/[0.02] opacity-90 hover:opacity-100',
    icon: 'bg-red-500/10 text-red-600 dark:text-red-400',
    badge: 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30',
    dot: 'bg-red-500',
  },
}

const ORIGIN_LABEL: Record<'manual' | 'request' | 'legacy', string | null> = {
  manual: 'Concessão manual',
  request: 'Por pedido aprovado',
  legacy: null,
}

const fieldClass =
  'mt-1 h-10 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base'
const buttonBase =
  'flex cursor-pointer items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50'

interface UserGrantsHistoryProps {
  userId: string
  /** Nome da conta, para o texto da confirmação. */
  userName?: string
  /** Revogar é do superadmin Pagana, e nunca sobre a própria conta. */
  canRevoke: boolean
}

/**
 * O histórico de concessões da conta (PP-385): paginado e filtrado no
 * servidor (PP-288), com as revogadas no histórico (PP-384).
 *
 * Abre em "Ativas" — o que a conta pode fazer agora —, e "Vencidas",
 * "Revogadas" e "Todas" mostram o resto. Só uma concessão ATIVA pode ser
 * revogada: vencida já não vale nada, e revogada já foi; não existe "apagar".
 */
export function UserGrantsHistory({ userId, userName, canRevoke }: UserGrantsHistoryProps) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<StatusFilter>('ACTIVE')
  const [createdFrom, setCreatedFrom] = useState('')
  const [createdTo, setCreatedTo] = useState('')
  const [page, setPage] = useState(1)
  const [confirming, setConfirming] = useState<{
    permission: PermissionFlag
    label: string
  } | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  const invertedRange = Boolean(createdFrom && createdTo && createdFrom > createdTo)
  const params: ListUserGrantsParams = {
    ...(status && { status }),
    ...(createdFrom && { createdFrom: dayStartIso(createdFrom) }),
    ...(createdTo && { createdTo: dayStartIso(createdTo, 1) }),
    limit: GRANTS_PAGE_SIZE,
    offset: (page - 1) * GRANTS_PAGE_SIZE,
  }
  const grantsQuery = useQuery({
    queryKey: [...userGrantsKey(userId), 'page', params],
    queryFn: () => listUserGrants(userId, params),
    enabled: !invertedRange,
    placeholderData: keepPreviousData,
  })
  const permissionsCatalog = usePermissionsCatalog(true)

  const total = grantsQuery.data?.total ?? 0
  const lastPage = Math.max(1, Math.ceil(total / GRANTS_PAGE_SIZE))
  // Revogar o último item da última página (num filtro "Ativas") a esvazia:
  // volta para a última página que ainda tem algo.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (grantsQuery.isSuccess && !grantsQuery.isPlaceholderData && page > lastPage) {
      setPage(lastPage)
    }
  }, [grantsQuery.isSuccess, grantsQuery.isPlaceholderData, page, lastPage])
  /* eslint-enable react-hooks/set-state-in-effect */

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: userGrantsKey(userId) })
    await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId) })
  }

  const revokeMutation = useMutation({
    mutationFn: (permission: PermissionFlag) => revokeUserPermission(userId, permission),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      setConfirming(null)
      notify.success(
        'Permissão revogada',
        'A concessão fica registrada como revogada até ser concedida de novo, e as sessões do usuário foram encerradas.',
      )
      await refresh()
    },
    onError: async (error) => {
      setConfirming(null)
      // PP-384: revogar o que já está revogado (outra aba, outro
      // administrador) é 404. O efeito pedido já vale: relê a lista.
      if (error instanceof ApiError && error.status === 404) {
        notify.info('Concessão já revogada', normalizeError(error).message)
        await refresh()
        return
      }
      notify.error(
        'Não foi possível revogar a permissão',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PERMISSION_REQUIRED_BY_GRANTED:
              'Esta permissão é pré-requisito de outra concessão ativa. Revogue aquela primeiro.',
          },
          byStatus: {
            403: 'Seu usuário não tem permissão para revogar concessões.',
          },
          fallback: 'Revise a concessão e tente novamente.',
        }),
      )
    },
  })

  const channelOf = (grant: PermissionGrant) =>
    grant.channel ??
    permissionsCatalog.data?.find((item) => item.name === grant.permission)?.channel ??
    PERMISSION_PRESENTATION[grant.permission]?.channel ??
    'both'

  const filtered = Boolean(createdFrom || createdTo)
  const items = grantsQuery.data?.items ?? []

  return (
    <div className="mt-8">
      <div>
        <h3
          ref={heading}
          tabIndex={-1}
          className="text-sm font-black uppercase tracking-tight text-text-base outline-none"
        >
          Histórico de concessões
        </h3>
        <p className="mt-0.5 text-xs font-medium text-text-muted">
          A situação atual de cada permissão já concedida a este usuário (ativa, vencida ou
          revogada), das mais recentes para as mais antigas. Conceder de novo reativa a mesma
          concessão; o histórico completo de eventos fica na trilha de auditoria.
        </p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="block text-xs font-bold text-text-muted">
          Situação
          <select
            aria-label="Situação das concessões"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as StatusFilter)
              setPage(1)
            }}
            className={fieldClass}
          >
            {STATUS_FILTER_OPTIONS.map((option) => (
              <option key={option.value || 'all'} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-bold text-text-muted">
          Primeira concessão a partir de
          <input
            type="date"
            aria-label="Primeira concessão a partir de"
            value={createdFrom}
            max={createdTo || undefined}
            onChange={(event) => {
              setCreatedFrom(event.target.value)
              setPage(1)
            }}
            className={fieldClass}
          />
        </label>
        <label className="block text-xs font-bold text-text-muted">
          Primeira concessão até
          <input
            type="date"
            aria-label="Primeira concessão até"
            value={createdTo}
            min={createdFrom || undefined}
            onChange={(event) => {
              setCreatedTo(event.target.value)
              setPage(1)
            }}
            className={fieldClass}
          />
        </label>
      </div>
      {filtered && (
        <button
          type="button"
          onClick={() => {
            setCreatedFrom('')
            setCreatedTo('')
            setPage(1)
          }}
          className="mt-2 text-xs font-bold text-primary hover:underline"
        >
          Limpar período
        </button>
      )}
      {invertedRange && (
        <p role="alert" className="mt-2 text-xs font-bold text-red-500">
          A data inicial do período é depois da data final.
        </p>
      )}

      <div className="mt-4 space-y-3" aria-busy={grantsQuery.isFetching}>
        {grantsQuery.isError && !invertedRange && (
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
        {!invertedRange &&
          items.map((grant, index) => (
            <GrantRow
              key={grant.id ?? `${grant.permission}:${grant.createdAt}:${index}`}
              grant={grant}
              channel={channelOf(grant)}
              canRevoke={canRevoke}
              revoking={revokeMutation.isPending}
              onRevoke={(label) => setConfirming({ permission: grant.permission, label })}
            />
          ))}
        {!invertedRange && grantsQuery.isSuccess && items.length === 0 && (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-sm font-medium text-text-muted text-center">
            {filtered ? `${EMPTY_TEXT[status].slice(0, -1)} no período.` : EMPTY_TEXT[status]}
            {status === 'ACTIVE' &&
              !filtered &&
              ' Aplique um perfil ou adicione uma permissão avulsa.'}
          </div>
        )}
      </div>

      {!invertedRange && total > GRANTS_PAGE_SIZE && (
        <div className="mt-4 overflow-hidden rounded-2xl border border-border">
          <PaginationControl
            total={total}
            page={Math.min(page, lastPage)}
            limit={GRANTS_PAGE_SIZE}
            onPageChange={setPage}
          />
        </div>
      )}

      {confirming && (
        <Dialog
          title="Revogar permissão"
          returnFocusFallback={heading}
          dismissible={!revokeMutation.isPending}
          onClose={() => setConfirming(null)}
          actions={
            <>
              <button
                type="button"
                className={`${buttonBase} border border-border`}
                disabled={revokeMutation.isPending}
                onClick={() => setConfirming(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={`${buttonBase} bg-red-600 text-white`}
                disabled={revokeMutation.isPending}
                onClick={() => revokeMutation.mutate(confirming.permission)}
              >
                {revokeMutation.isPending ? 'Revogando...' : 'Revogar'}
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
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li>
              <strong className="text-text-base">
                O usuário será desconectado de todas as sessões
              </strong>{' '}
              (Web e App) e precisará entrar de novo.
            </li>
            <li>A concessão fica registrada como revogada até ser concedida de novo.</li>
          </ul>
        </Dialog>
      )}
    </div>
  )
}

function GrantRow({
  grant,
  channel,
  canRevoke,
  revoking,
  onRevoke,
}: {
  grant: PermissionGrant
  channel: 'web' | 'app' | 'both'
  canRevoke: boolean
  revoking: boolean
  onRevoke: (label: string) => void
}) {
  const status = grantStatusOf(grant)
  const style = STATUS_STYLE[status]
  // O autor vem só como id: o nome sai da mesma consulta de rótulo, em cache,
  // para quem concedeu e para quem revogou. Sem nome (fora do alcance, ainda
  // carregando), o "por …" some — nunca o UUID cru.
  const grantedByLabel = useUserLabel(grant.grantedBy)
  const revokedByLabel = useUserLabel(status === 'REVOKED' ? grant.revokedBy : null)
  const presentation = PERMISSION_PRESENTATION[grant.permission] ?? {
    label: grant.permission,
    description: 'Permissão do sistema',
    channel,
  }
  const createdAt = formatDate(grant.createdAt)
  const expiresAt = formatDate(grant.expiresAt)
  const revokedAt = formatDate(grant.revokedAt)

  let dateText: string
  if (status === 'REVOKED') {
    dateText = [
      revokedAt ? `Revogada em ${revokedAt}` : 'Revogada',
      revokedByLabel && `por ${revokedByLabel}`,
    ]
      .filter(Boolean)
      .join(' ')
  } else if (status === 'EXPIRED') {
    dateText = expiresAt ? `Venceu em ${expiresAt}` : 'Vencida'
  } else {
    dateText = expiresAt ? `Válida até ${expiresAt}` : 'Sem prazo de expiração'
  }

  return (
    <div
      data-testid="grant-row"
      className={`group relative flex flex-col gap-4 rounded-2xl border p-4 sm:p-5 transition-all duration-200 min-w-0 md:flex-row md:items-center md:justify-between ${style.card}`}
    >
      <div className="flex items-start gap-3.5 min-w-0 flex-1">
        <div
          className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors ${style.icon}`}
        >
          {status === 'ACTIVE' ? (
            <ShieldCheck size={18} />
          ) : status === 'EXPIRED' ? (
            <Clock size={18} />
          ) : (
            <ShieldOff size={18} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-bold text-text-base text-sm sm:text-base truncate">
              {presentation.label}
            </h4>
            <span className="font-mono text-[11px] text-text-muted/80 bg-input/50 px-1.5 py-0.5 rounded border border-border/40 truncate max-w-[180px]">
              {grant.permission}
            </span>
          </div>

          {presentation.description && (
            <p className="mt-1 text-xs text-text-muted line-clamp-1">{presentation.description}</p>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-page/80 px-2.5 py-1 text-xs font-semibold text-text-muted border border-border/50">
              {channel === 'web' ? (
                <Monitor size={12} className="text-blue-500" />
              ) : channel === 'app' ? (
                <Smartphone size={12} className="text-purple-500" />
              ) : (
                <Layers size={12} className="text-indigo-500" />
              )}
              {PERMISSION_CHANNEL_LABEL[channel]}
            </span>

            {/* PP-362: `grantedVia` é interno (`manual`, `request:<id>` ou, em linha
                antiga, nome de perfil): só a origem classificada vira texto. */}
            {ORIGIN_LABEL[grant.origin?.kind ?? 'legacy'] && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-page/80 px-2.5 py-1 text-xs font-semibold text-text-muted border border-border/50">
                <Layers size={12} className="text-text-muted/70" />
                {ORIGIN_LABEL[grant.origin?.kind ?? 'legacy']}
              </span>
            )}

            {/* Dois momentos diferentes (contrato da API): `createdAt` é a
                PRIMEIRA concessão e não muda quando ela é concedida de novo;
                `grantedBy` é quem concedeu por ÚLTIMO. */}
            {createdAt && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-page/80 px-2.5 py-1 text-xs font-semibold text-text-muted border border-border/50">
                <Clock size={12} className="text-text-muted/70" />
                {`Concedida pela primeira vez em ${createdAt}`}
              </span>
            )}
            {grantedByLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-page/80 px-2.5 py-1 text-xs font-semibold text-text-muted border border-border/50">
                <UserRound size={12} className="text-text-muted/70" />
                {`Última concessão por ${grantedByLabel}`}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 pt-3 border-t border-border/40 md:pt-0 md:border-0 md:justify-end shrink-0">
        <div className="flex flex-col items-start md:items-end gap-1">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${style.badge}`}
          >
            <span className={`size-1.5 rounded-full ${style.dot}`} />
            {style.label}
          </span>

          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
            <Calendar size={12} className="text-text-muted/70" />
            {dateText}
          </span>
        </div>

        {canRevoke && status === 'ACTIVE' && (
          <button
            type="button"
            aria-label={`Revogar ${presentation.label}`}
            title={`Revogar ${presentation.label}`}
            disabled={revoking}
            onClick={() => onRevoke(presentation.label)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-bold text-text-muted transition-all hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 disabled:opacity-50 shrink-0"
          >
            <Ban size={14} /> Revogar
          </button>
        )}
      </div>
    </div>
  )
}
