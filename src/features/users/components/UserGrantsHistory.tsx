import { useEffect } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  Calendar,
  Clock,
  Layers,
  Monitor,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  UserRound,
} from 'lucide-react'
import { PaginationControl } from '../../../components/common/PaginationControl'
import { useListState } from '../../../hooks/use-list-state'
import { normalizeError } from '../../../lib/errors'
import { usePermissionsCatalog } from '../../auth/hooks/use-permissions-catalog'
import {
  PERMISSION_CHANNEL_LABEL,
  PERMISSION_PRESENTATION,
} from '../../profiles/permission-presentation'
import { useUserLabel } from '../../sync-config/hooks/use-user-label'
import { listUserGrants, type ListUserGrantsParams } from '../api/user-access-api'
import type { PermissionGrant, PermissionGrantStatus } from '../types/user.types'
import {
  GRANTS_PAGE_SIZE,
  GRANTS_PAGE_SIZES,
  GRANTS_STATUS_FILTERS,
  dayStartIso,
  grantStatusOf,
  userGrantsKey,
  type GrantsStatusFilter,
} from '../user-grants'
import { formatGrantDate } from '../grant-display'
import { resolvePermissionChannel } from '../../profiles/permission-channel'

/** `ALL` = todas as situações (o servidor devolve as três; não vai `status`). */
type StatusFilter = GrantsStatusFilter

const STATUS_FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'ACTIVE', label: 'Ativas' },
  { value: 'EXPIRED', label: 'Vencidas' },
  { value: 'REVOKED', label: 'Revogadas' },
  { value: 'ALL', label: 'Todas' },
]

const EMPTY_TEXT: Record<StatusFilter, string> = {
  ACTIVE: 'Nenhuma concessão ativa.',
  EXPIRED: 'Nenhuma concessão vencida.',
  REVOKED: 'Nenhuma concessão revogada.',
  ALL: 'Nenhuma concessão registrada.',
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

interface UserGrantsHistoryProps {
  userId: string
}

/**
 * O histórico de concessões da conta (PP-385): paginado e filtrado no
 * servidor (PP-288), com as revogadas no histórico (PP-384).
 *
 * Abre em "Ativas" — o que a conta pode fazer agora —, e "Vencidas",
 * "Revogadas" e "Todas" mostram o resto. Só leitura (PP-370): revogar mora na
 * seção "Permissões adicionais".
 */
export function UserGrantsHistory({ userId }: UserGrantsHistoryProps) {
  // Página, tamanho e filtros vivem na URL (e no sessionStorage da rota): voltar
  // para a aba restaura o que estava, e o link compartilha o recorte (PP-297).
  const list = useListState({
    filters: ['status', 'createdFrom', 'createdTo'],
    defaults: { status: 'ACTIVE' },
    filterOptions: { status: GRANTS_STATUS_FILTERS },
    defaultLimit: GRANTS_PAGE_SIZE,
  })
  const status = (list.filters.status ?? 'ACTIVE') as StatusFilter
  const createdFrom = list.filters.createdFrom ?? ''
  const createdTo = list.filters.createdTo ?? ''
  const { page, setPage } = list
  // Um `limit` fora dos tamanhos oferecidos (link velho, URL editada) vale o padrão.
  const limit = GRANTS_PAGE_SIZES.some((size) => size === list.limit)
    ? list.limit
    : GRANTS_PAGE_SIZE

  const invertedRange = Boolean(createdFrom && createdTo && createdFrom > createdTo)
  const params: ListUserGrantsParams = {
    ...(status !== 'ALL' && { status }),
    ...(createdFrom && { createdFrom: dayStartIso(createdFrom) }),
    ...(createdTo && { createdTo: dayStartIso(createdTo, 1) }),
    limit,
    offset: (page - 1) * limit,
  }
  const grantsQuery = useQuery({
    queryKey: [...userGrantsKey(userId), 'page', params],
    queryFn: () => listUserGrants(userId, params),
    enabled: !invertedRange,
    placeholderData: keepPreviousData,
  })
  const permissionsCatalog = usePermissionsCatalog(true)

  const total = grantsQuery.data?.total ?? 0
  const lastPage = Math.max(1, Math.ceil(total / limit))
  // A lista encolheu por fora (revogada na seção de adicionais, vencida,
  // outra aba) e a página atual ficou vazia: volta para a última com algo.
  useEffect(() => {
    if (grantsQuery.isSuccess && !grantsQuery.isPlaceholderData && page > lastPage) {
      setPage(lastPage)
    }
  }, [grantsQuery.isSuccess, grantsQuery.isPlaceholderData, page, lastPage, setPage])

  // A mesma ordem de toda tela (`resolvePermissionChannel`): catálogo da API,
  // depois o canal da concessão, depois a apresentação local.
  const channelOf = (grant: PermissionGrant) =>
    resolvePermissionChannel(grant.permission, {
      catalog: permissionsCatalog.data,
      grantChannel: grant.channel,
    }) ?? 'both'

  const filtered = Boolean(createdFrom || createdTo)
  const items = grantsQuery.data?.items ?? []

  return (
    <div className="mt-8">
      <div>
        <h3 className="text-sm font-black uppercase tracking-tight text-text-base">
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
            onChange={(event) => list.setFilter('status', event.target.value)}
            className={fieldClass}
          >
            {STATUS_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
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
            onChange={(event) => list.setFilter('createdFrom', event.target.value)}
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
            onChange={(event) => list.setFilter('createdTo', event.target.value)}
            className={fieldClass}
          />
        </label>
      </div>
      {filtered && (
        <button
          type="button"
          onClick={() => {
            list.setFilter('createdFrom', null)
            list.setFilter('createdTo', null)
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
        {!invertedRange && grantsQuery.isPending && (
          <p
            role="status"
            className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm font-medium text-text-muted"
          >
            Carregando histórico…
          </p>
        )}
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

      {!invertedRange && total > 0 && (
        <div className="mt-4 overflow-hidden rounded-2xl border border-border">
          <PaginationControl
            total={total}
            page={Math.min(page, lastPage)}
            limit={limit}
            onPageChange={setPage}
            onLimitChange={list.setLimit}
            pageSizeOptions={[...GRANTS_PAGE_SIZES]}
          />
        </div>
      )}
    </div>
  )
}

function GrantRow({ grant, channel }: { grant: PermissionGrant; channel: 'web' | 'app' | 'both' }) {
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
  const createdAt = formatGrantDate(grant.createdAt)
  const expiresAt = formatGrantDate(grant.expiresAt)
  const revokedAt = formatGrantDate(grant.revokedAt)
  // Sem o nome de quem concedeu: o cartão já diz "Última concessão por X".
  const origin = ORIGIN_LABEL[grant.origin?.kind ?? 'legacy']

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
            {origin && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-page/80 px-2.5 py-1 text-xs font-semibold text-text-muted border border-border/50">
                <Layers size={12} className="text-text-muted/70" />
                {origin}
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
      </div>
    </div>
  )
}
