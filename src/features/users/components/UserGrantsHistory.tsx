import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  Calendar,
  ChevronDown,
  Clock,
  History,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react'
import { PaginationControl } from '../../../components/common/PaginationControl'
import { useListState } from '../../../hooks/use-list-state'
import { normalizeError } from '../../../lib/errors'
import { PERMISSION_CHANNEL_LABEL, type PermissionChannel } from '../../profiles/permission-channel'
import { usePermissionPresentation } from '../../auth/hooks/use-permission-presentation'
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
  { label: string; icon: string; badge: string; dot: string }
> = {
  ACTIVE: {
    label: 'Ativa',
    icon: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25',
    dot: 'bg-emerald-500',
  },
  EXPIRED: {
    label: 'Vencida',
    icon: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/25',
    dot: 'bg-amber-500',
  },
  REVOKED: {
    label: 'Revogada',
    icon: 'bg-red-500/10 text-red-600 dark:text-red-400',
    badge: 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/25',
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
  /** Define se o histórico começa expandido (padrão: true). */
  defaultOpen?: boolean
}

/**
 * O histórico de concessões da conta (PP-385): paginado e filtrado no
 * servidor (PP-288), com as revogadas no histórico (PP-384).
 *
 * Abre em "Ativas" — o que a conta pode fazer agora —, e "Vencidas",
 * "Revogadas" e "Todas" mostram o resto. Só leitura (PP-370): revogar mora na
 * seção "Permissões adicionais".
 */
export function UserGrantsHistory({ userId, defaultOpen = true }: UserGrantsHistoryProps) {
  const [open, setOpen] = useState(defaultOpen)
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
  const presentation = usePermissionPresentation()

  const total = grantsQuery.data?.total ?? 0
  const lastPage = Math.max(1, Math.ceil(total / limit))
  // A lista encolheu por fora (revogada na seção de adicionais, vencida,
  // outra aba) e a página atual ficou vazia: volta para a última com algo.
  useEffect(() => {
    if (grantsQuery.isSuccess && !grantsQuery.isPlaceholderData && page > lastPage) {
      setPage(lastPage)
    }
  }, [grantsQuery.isSuccess, grantsQuery.isPlaceholderData, page, lastPage, setPage])

  // A mesma ordem de toda tela: catálogo da API, depois o canal da concessão.
  // Sem nenhum dos dois, nenhum chip — nunca um "os dois" inventado.
  const channelOf = (grant: PermissionGrant) =>
    presentation.channelOf(grant.permission, grant.channel)

  const filtered = Boolean(createdFrom || createdTo)
  const items = grantsQuery.data?.items ?? []

  return (
    <div
      className={`mt-6 overflow-hidden rounded-2xl border bg-surface transition-colors ${
        open ? 'border-primary/35' : 'border-border hover:border-primary/30'
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`group flex w-full cursor-pointer flex-col gap-3 px-4 py-3.5 text-left transition-colors md:flex-row md:items-center md:justify-between ${
          open ? 'bg-primary/[0.05] hover:bg-primary/[0.08]' : 'bg-surface hover:bg-primary/[0.04]'
        }`}
      >
        <div className="flex min-w-0 items-start gap-2.5 md:items-center">
          <span
            className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors md:mt-0 ${
              open
                ? 'border-primary bg-primary text-white'
                : 'border-border/70 bg-card text-text-muted group-hover:border-primary/30 group-hover:text-primary dark:group-hover:border-purple-400/40 dark:group-hover:text-purple-200'
            }`}
          >
            <History size={14} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold uppercase tracking-tight text-text-base">
                Histórico de concessões
              </h3>
              {grantsQuery.isSuccess && (
                <span className="whitespace-nowrap rounded-full border border-border/70 bg-card px-2 py-0.5 text-[11px] font-semibold text-text-muted">
                  {total} {total === 1 ? 'registro' : 'registros'}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-text-muted">
              A situação atual de cada permissão já concedida a este usuário (ativa, vencida ou
              revogada), das mais recentes para as mais antigas. Conceder de novo reativa a mesma
              concessão; o histórico completo de eventos fica na trilha de auditoria.
            </p>
          </div>
        </div>
        <span
          className={`inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors md:w-auto md:py-1.5 ${
            open
              ? 'border-primary/35 bg-surface text-primary dark:border-purple-400/45 dark:bg-primary/25 dark:text-purple-100'
              : 'border-primary/30 bg-primary/10 text-primary group-hover:bg-primary group-hover:text-white dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:group-hover:border-primary dark:group-hover:bg-primary dark:group-hover:text-white'
          }`}
        >
          {open ? 'Ocultar' : 'Ver histórico'}
          <ChevronDown
            size={14}
            className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div className="border-t border-border p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-semibold text-text-muted">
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
            <label className="block text-xs font-semibold text-text-muted">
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
            <label className="block text-xs font-semibold text-text-muted">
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
              className="mt-2 text-xs font-semibold text-primary hover:underline"
            >
              Limpar período
            </button>
          )}
          {invertedRange && (
            <p role="alert" className="mt-2 text-xs font-semibold text-red-500">
              A data inicial do período é depois da data final.
            </p>
          )}

          <div className="mt-4" aria-busy={grantsQuery.isFetching}>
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
                  className="text-xs font-semibold underline"
                >
                  Tentar de novo
                </button>
              </div>
            )}
            {!invertedRange && items.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-border bg-surface divide-y divide-border/60">
                {items.map((grant, index) => (
                  <GrantRow
                    key={grant.id ?? `${grant.permission}:${grant.createdAt}:${index}`}
                    grant={grant}
                    channel={channelOf(grant)}
                  />
                ))}
              </div>
            )}
            {!invertedRange && grantsQuery.isSuccess && items.length === 0 && (
              <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm font-medium text-text-muted">
                {filtered ? `${EMPTY_TEXT[status].slice(0, -1)} no período.` : EMPTY_TEXT[status]}
                {status === 'ACTIVE' &&
                  !filtered &&
                  ' Aplique um perfil ou adicione uma permissão avulsa.'}
              </div>
            )}
          </div>

          {!invertedRange && total > 0 && (
            <div className="mt-4 overflow-hidden rounded-xl border border-border">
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
      )}
    </div>
  )
}

function GrantRow({ grant, channel }: { grant: PermissionGrant; channel?: PermissionChannel }) {
  const status = grantStatusOf(grant)
  const style = STATUS_STYLE[status]
  // O autor vem só como id: o nome sai da mesma consulta de rótulo, em cache,
  // para quem concedeu e para quem revogou. Sem nome (fora do alcance, ainda
  // carregando), o "por …" some — nunca o UUID cru.
  const grantedByLabel = useUserLabel(grant.grantedBy)
  const revokedByLabel = useUserLabel(status === 'REVOKED' ? grant.revokedBy : null)
  const { labelOf, includesOf } = usePermissionPresentation()
  const presentation = {
    label: labelOf(grant.permission),
    description: includesOf(grant.permission),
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

  const metaParts = [
    channel ? PERMISSION_CHANNEL_LABEL[channel] : null,
    origin,
    createdAt ? `Concedida pela primeira vez em ${createdAt}` : null,
    grantedByLabel ? `Última concessão por ${grantedByLabel}` : null,
  ].filter((part): part is string => Boolean(part))

  return (
    <div
      data-testid="grant-row"
      className="flex flex-col gap-2.5 px-4 py-3 transition-colors hover:bg-card/30 min-w-0 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <div
          className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg ${style.icon}`}
        >
          {status === 'ACTIVE' ? (
            <ShieldCheck size={14} />
          ) : status === 'EXPIRED' ? (
            <Clock size={14} />
          ) : (
            <ShieldOff size={14} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4
              title={grant.permission}
              className="text-[13px] font-semibold text-text-base break-words"
            >
              {presentation.label}
            </h4>
          </div>

          {presentation.description && (
            <p className="mt-0.5 text-[11px] text-text-muted line-clamp-1">
              {presentation.description}
            </p>
          )}

          {metaParts.length > 0 && (
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-text-muted">
              {metaParts.map((part, idx) => (
                <span key={part} className="inline-flex items-center gap-1.5">
                  {idx > 0 && <span aria-hidden="true">·</span>}
                  <span>{part}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-2 border-t border-border/60 sm:pt-0 sm:border-0 sm:flex-col sm:items-end sm:gap-1 shrink-0">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${style.badge}`}
        >
          <span className={`size-1.5 rounded-full ${style.dot}`} />
          {style.label}
        </span>

        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
          <Calendar size={11} className="text-text-muted/70" />
          {dateText}
        </span>
      </div>
    </div>
  )
}
