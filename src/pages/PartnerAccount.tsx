import { COURTESY_LABEL } from '../features/vouchers/voucher-value'
import { useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Download, Info, Loader2, Plus } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { PaginationControl } from '../components/common/PaginationControl'
import { getEstablishment } from '../features/establishments/api/establishments-api'
import {
  downloadAccountExport,
  getAccountSummary,
  listAccountEntries,
} from '../features/account/api/account-api'
import {
  DIRECTION_LABELS,
  KIND_LABELS,
  currentMonth,
  describeEntry,
  exportFiltersFrom,
  formatEntryAmount,
  hasAccountValues,
  isScopedAccount,
} from '../features/account/account'
import { AccountAdjustmentDialog } from '../features/account/components/AccountAdjustmentDialog'
import { AccountSummaryCard } from '../features/account/components/AccountSummaryCard'
import type {
  AccountDirection,
  AccountEntry,
  AccountEntryKind,
  AccountExportFormat,
  ListAccountEntriesParams,
} from '../features/account/types/account.types'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { describeExportRateLimit } from '../lib/errors/exportRateLimit'
import { formatCentsBRL, formatDateTime } from '../lib/format'
import { TruncatedText } from '../components/list/TruncatedText'
import { queryKeys } from '../lib/query/query-keys'
import { useListState } from '../hooks/use-list-state'

const TH_CLASS = 'px-5 py-4 text-[11px] font-semibold uppercase tracking-wider text-text-muted'
const TD_CLASS = 'px-5 py-4 text-sm text-text-base'
const SELECT_CLASS =
  'rounded-2xl border border-border bg-card px-4 py-3 text-sm font-bold text-text-base'

const PAGE_SIZE = 50

/** Os tipos de linha que a central recortada enxerga (PP-831): os que têm empresa/sala. */
const SCOPED_VISIBLE_KINDS: ReadonlySet<AccountEntryKind> = new Set([
  'VOUCHER_CONSUMED',
  'VOUCHER_CONSUMPTION_REVERSED',
  'STATEMENT_PAID',
])

/** O nome do parceiro, pronto para entrar num nome de arquivo. */
function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Para onde "Voltar" leva quando a tela não chegou com uma origem no `state`. */
const DEFAULT_BACK = { to: '/financeiro/fechamento', label: 'Voltar ao fechamento mensal' }

/** A tradução da recusa da API, por código: a frase é da tela, nunca o texto cru do servidor. */
const READ_ERRORS = {
  byCode: {
    ...COMMON_API_ERROR_MESSAGES,
    FORBIDDEN_ESTABLISHMENT:
      'Este parceiro está fora do seu vínculo. Você não pode ver a conta dele.',
  },
  byStatus: {
    400: 'Filtro inválido — confira o período e os filtros e tente novamente.',
    403: 'Seu perfil não tem acesso à conta deste parceiro.',
    404: 'Este parceiro não foi encontrado.',
  },
  fallback: 'Não foi possível carregar a conta do parceiro.',
} as const

function EntryRow({
  entry,
  showValues,
  showBalance,
}: {
  entry: AccountEntry
  showValues: boolean
  showBalance: boolean
}) {
  const amount = formatEntryAmount(entry)
  return (
    <tr
      data-slot={entry.quantitative ? 'quantitative-row' : 'entry-row'}
      className="hover:bg-primary/5"
    >
      <td className={`${TD_CLASS} whitespace-nowrap text-text-muted`}>
        {formatDateTime(entry.occurredAt)}
      </td>
      <td className={TD_CLASS}>
        <TruncatedText
          value={describeEntry(entry)}
          className="font-bold"
          maxWidthClass="max-w-[320px]"
        />
      </td>
      <td className={TD_CLASS}>
        <span
          className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-wider ${
            entry.direction === 'CREDIT'
              ? 'bg-emerald-500/10 text-emerald-600'
              : 'bg-red-500/10 text-red-500'
          }`}
        >
          {DIRECTION_LABELS[entry.direction]}
        </span>
      </td>
      {showValues && (
        <td className={`${TD_CLASS} text-right font-bold`}>
          {amount ?? (
            <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              {COURTESY_LABEL}
            </span>
          )}
        </td>
      )}
      {showBalance && (
        <td className={`${TD_CLASS} text-right font-bold`}>
          {formatCentsBRL(entry.balanceAfterCents)}
        </td>
      )}
    </tr>
  )
}

export function PartnerAccount() {
  const { partnerId = '' } = useParams<{ partnerId: string }>()
  const queryClient = useQueryClient()
  const [adjusting, setAdjusting] = useState(false)

  // Quem trouxe o operador até aqui — `PartnerDetails` ou `DetailedStatement` —
  // repassa a própria rota pelo `state` do `Link`. Sem isso (link direto, aba
  // nova), cai no fechamento mensal.
  const location = useLocation()
  const back = (location.state as { backTo?: string; backLabel?: string } | null) ?? {}
  const backTo = back.backTo ?? DEFAULT_BACK.to
  const backLabel = back.backLabel ?? DEFAULT_BACK.label

  // O recorte — período, tipo e direção — vive no ENDEREÇO: recarregar, compartilhar
  // o link e voltar pelo histórico reabrem o mesmo recorte. O período ausente da
  // URL vale o mês corrente, e é ele que vai à API, sempre explícito.
  const list = useListState({
    filters: ['period', 'kind', 'direction'],
    defaults: { period: currentMonth() },
    defaultLimit: PAGE_SIZE,
  })
  const period = list.filters.period

  const partnerQuery = useQuery({
    queryKey: queryKeys.establishments.detail(partnerId),
    queryFn: () => getEstablishment(partnerId),
    enabled: Boolean(partnerId),
  })

  const summaryQuery = useQuery({
    queryKey: queryKeys.account.summary(partnerId, period),
    queryFn: () => getAccountSummary(partnerId, { period }),
    enabled: Boolean(partnerId),
    // Ao trocar o mês, o resumo anterior segura o que ele diz sobre QUEM lê —
    // `scoped` e a presença dos valores — até o novo chegar. Sem isto, a central
    // recortada voltava a ver "Lançar ajuste" e a coluna de saldo a cada troca.
    // Os números dele não aparecem: enquanto é placeholder, a tela mostra o
    // esqueleto, como antes. Só o resumo do MESMO parceiro serve: trocar de
    // parceiro com a tela montada (só o parâmetro da rota muda) não pode herdar
    // o `scoped` de outra conta.
    placeholderData: (previous) => (previous?.establishmentId === partnerId ? previous : undefined),
  })

  const entriesParams = useMemo<ListAccountEntriesParams>(
    () => ({
      ...exportFiltersFrom(list.filters),
      limit: list.limit,
      offset: (list.page - 1) * list.limit,
    }),
    [list.filters, list.limit, list.page],
  )
  const entriesQuery = useQuery({
    queryKey: queryKeys.account.entries(partnerId, entriesParams as Record<string, unknown>),
    queryFn: () => listAccountEntries(partnerId, entriesParams),
    enabled: Boolean(partnerId),
  })

  const items = useMemo(() => entriesQuery.data?.items ?? [], [entriesQuery.data])

  // Os valores somem inteiros — não viram zero — para quem não tem permissão
  // monetária; ver `account.types.ts`. Decidido pela resposta do RESUMO, que é
  // quem diz o que este chamador pode ver, e só depois de ela chegar.
  const showValues = !(summaryQuery.isSuccess && !hasAccountValues(summaryQuery.data))

  // A central recortada por empresa/sala (PP-831) vê as linhas do seu recorte,
  // com valor quando tem permissão monetária, mas nenhum saldo: o saldo é da
  // conta inteira e, por diferença, revelaria as outras empresas/salas. Também
  // não lança ajuste — ele não tem empresa e move o saldo da conta inteira (a
  // API recusa com `SCOPED_ACCOUNT_CANNOT_ADJUST`).
  const scoped = isScopedAccount(summaryQuery.data)
  const showBalance = showValues && !scoped
  // O ajuste só é oferecido depois que a leitura CONFIRMOU a conta inteira: o
  // `scoped` vem do resumo, e oferecer o botão antes dele chegar (ou com ele em
  // erro) era oferecê-lo a quem a API recusa.
  const canAdjust = summaryQuery.isSuccess && !scoped
  const columnCount = 3 + (showValues ? 1 : 0) + (showBalance ? 1 : 0)

  const readError = summaryQuery.isError
    ? describeApiError(summaryQuery.error, READ_ERRORS)
    : entriesQuery.isError
      ? describeApiError(entriesQuery.error, READ_ERRORS)
      : null

  const partnerName = partnerQuery.data?.name

  // Um export por vez: o arquivo do recorte inteiro demora, e sem a trava cada
  // clique de "não aconteceu nada" disparava outro pedido e outro download.
  const [exporting, setExporting] = useState<AccountExportFormat | null>(null)

  const handleExport = async (format: AccountExportFormat) => {
    if (exporting) return
    setExporting(format)
    try {
      const slug = partnerName ? slugify(partnerName) : partnerId.slice(0, 8)
      await downloadAccountExport(
        partnerId,
        format,
        exportFiltersFrom(list.filters),
        `conta-${slug}-${period}.${format}`,
      )
      notify.success(
        'Download concluído',
        `Conta do parceiro gerada em ${format === 'pdf' ? 'PDF' : 'planilha'}.`,
      )
    } catch (err) {
      notify.error(
        'Erro no export',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            FORBIDDEN_ESTABLISHMENT: READ_ERRORS.byCode.FORBIDDEN_ESTABLISHMENT,
            ACCOUNT_EXPORT_ROW_LIMIT_EXCEEDED:
              'O recorte tem lançamentos demais para um arquivo só. Estreite o período — ou o tipo — e tente de novo.',
          },
          byStatus: {
            403: 'Seu perfil não pode exportar a conta deste parceiro.',
            // O limite de exports por usuário, com o tempo de espera (PP-325).
            429: describeExportRateLimit(err),
          },
          fallback: 'Não foi possível gerar a conta do parceiro.',
        }),
      )
    } finally {
      setExporting(null)
    }
  }

  const filtered = Boolean(list.filters.kind || list.filters.direction)

  // A recortada só recebe as linhas atribuíveis a uma empresa/sala: oferecer
  // "Ajuste manual" ou "Exceção aprovada" a ela daria sempre lista vazia, lida
  // como "não aconteceu". O tipo que já está no endereço continua na lista,
  // para o filtro não mostrar um valor que não existe nas opções.
  // Um tipo fora do recorte (vindo de um link compartilhado) volta sempre vazio:
  // dizer "nenhum lançamento" seria afirmar que não aconteceu.
  const kindOutOfScope = Boolean(
    scoped &&
    list.filters.kind &&
    Object.hasOwn(KIND_LABELS, list.filters.kind) &&
    !SCOPED_VISIBLE_KINDS.has(list.filters.kind as AccountEntryKind),
  )
  const kindOptions = (Object.keys(KIND_LABELS) as AccountEntryKind[]).filter(
    (kind) => !scoped || SCOPED_VISIBLE_KINDS.has(kind) || kind === list.filters.kind,
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <header className="flex flex-col gap-4">
        <Link
          to={backTo}
          className="inline-flex w-fit items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted hover:text-primary transition-colors"
        >
          <ArrowLeft size={16} />
          {backLabel}
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tighter text-text-base">
              Conta do parceiro
            </h1>
            <p className="text-sm md:text-base text-text-muted font-medium mt-1">
              {partnerName ? (
                <span className="font-semibold text-text-base">{partnerName} — </span>
              ) : null}
              {scoped
                ? 'Cada entrada e saída do seu recorte, como um extrato bancário.'
                : 'Cada entrada e saída, com o saldo depois dela, como um extrato bancário.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {canAdjust && (
              <button
                type="button"
                onClick={() => setAdjusting(true)}
                className="inline-flex items-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-white cursor-pointer"
              >
                <Plus size={18} /> Lançar ajuste
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExport('pdf')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm font-semibold text-text-base hover:border-primary hover:text-primary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {exporting === 'pdf' ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <Download size={18} />
              )}
              {exporting === 'pdf' ? 'Gerando...' : 'PDF'}
            </button>
            <button
              type="button"
              onClick={() => void handleExport('xlsx')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm font-semibold text-text-base hover:border-primary hover:text-primary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {exporting === 'xlsx' ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <Download size={18} />
              )}
              {exporting === 'xlsx' ? 'Gerando...' : 'Planilha'}
            </button>
          </div>
        </div>
      </header>

      {scoped && (
        <div
          role="note"
          data-slot="scoped-account-notice"
          className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-700 dark:text-amber-400"
        >
          <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>
            Visão parcial: aparecem só os consumos e pagamentos das empresas e salas do seu acesso,
            sem o saldo da conta inteira.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            Mês
          </span>
          <input
            type="month"
            aria-label="Mês"
            value={period}
            onChange={(e) => list.setFilter('period', e.target.value || null)}
            className={SELECT_CLASS}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            Tipo
          </span>
          <select
            aria-label="Tipo"
            value={list.filters.kind ?? ''}
            onChange={(e) => list.setFilter('kind', e.target.value || null)}
            className={SELECT_CLASS}
          >
            <option value="">Todos</option>
            {kindOptions.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_LABELS[kind]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            Direção
          </span>
          <select
            aria-label="Direção"
            value={list.filters.direction ?? ''}
            onChange={(e) => list.setFilter('direction', e.target.value || null)}
            className={SELECT_CLASS}
          >
            <option value="">Todas</option>
            {(Object.keys(DIRECTION_LABELS) as AccountDirection[]).map((direction) => (
              <option key={direction} value={direction}>
                {DIRECTION_LABELS[direction]}s
              </option>
            ))}
          </select>
        </label>
      </div>

      {readError ? (
        <div
          data-slot="account-error"
          role="alert"
          className="rounded-[28px] border border-border bg-card/40 p-10 text-center"
        >
          <p className="text-sm font-bold text-red-500">{readError}</p>
          <button
            type="button"
            onClick={() => {
              void summaryQuery.refetch()
              void entriesQuery.refetch()
            }}
            className="mt-3 text-sm font-semibold text-primary cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      ) : (
        <>
          {summaryQuery.isPending || summaryQuery.isPlaceholderData ? (
            <div data-slot="summary-skeleton" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-24 rounded-3xl bg-border/60 animate-pulse" />
              ))}
            </div>
          ) : (
            summaryQuery.data && <AccountSummaryCard summary={summaryQuery.data} />
          )}

          <div className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left">
                <thead className="bg-page/60 border-b border-border">
                  <tr>
                    <th className={TH_CLASS}>Data</th>
                    <th className={TH_CLASS}>Descrição</th>
                    <th className={TH_CLASS}>Tipo</th>
                    {showValues && <th className={`${TH_CLASS} text-right`}>Valor</th>}
                    {showBalance && <th className={`${TH_CLASS} text-right`}>Saldo após</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {entriesQuery.isPending ? (
                    Array.from({ length: 6 }, (_, i) => (
                      <tr key={i} data-slot="skeleton-row">
                        {Array.from({ length: columnCount }, (_c, j) => (
                          <td key={j} className="px-5 py-5">
                            <div className="h-4 rounded-lg bg-border/60 animate-pulse" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={columnCount}
                        data-slot="empty"
                        className="px-5 py-12 text-center text-sm font-bold text-text-muted"
                      >
                        {kindOutOfScope
                          ? 'Este tipo de lançamento não aparece na sua visão parcial da conta.'
                          : filtered
                            ? 'Nenhum lançamento neste período com esses filtros.'
                            : 'Nenhum lançamento neste período.'}
                      </td>
                    </tr>
                  ) : (
                    items.map((entry) => (
                      <EntryRow
                        key={entry.id}
                        entry={entry}
                        showValues={showValues}
                        showBalance={showBalance}
                      />
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <PaginationControl
              total={entriesQuery.data?.total ?? 0}
              page={list.page}
              limit={list.limit}
              onPageChange={list.setPage}
              onLimitChange={list.setLimit}
            />
          </div>
        </>
      )}

      {adjusting && (
        <AccountAdjustmentDialog
          partnerId={partnerId}
          period={period}
          onCancel={() => setAdjusting(false)}
          onPosted={() => {
            setAdjusting(false)
            notify.success('Ajuste lançado', 'A conta foi atualizada.')
            // A linha e o saldo vêm da API, relidos — nunca somados no cliente.
            void queryClient.invalidateQueries({ queryKey: queryKeys.account.all(partnerId) })
          }}
          onScopedRefusal={() => {
            // Nada foi gravado, mas o acesso mudou: o resumo (que diz `scoped`) e as
            // linhas em cache são da conta inteira, e a visão agora é recortada.
            // `reset`, não `invalidate`: os meses já visitados guardariam o resumo
            // antigo e o serviriam como dado bom ao voltar a eles.
            void queryClient.resetQueries({ queryKey: queryKeys.account.all(partnerId) })
          }}
        />
      )}
    </div>
  )
}
