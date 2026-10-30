import { Fragment, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Loader2 } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { notify } from '../components/@core/CustomToast'
import { Can } from '../features/auth/components/Can'
import { accountPath } from '../features/account/account'
import { ListToolbar } from '../components/list/ListToolbar'
import { PaginationControl } from '../components/common/PaginationControl'
import { PICKER_PAGE_SIZE } from '../components/common/Combobox'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { previousMonth } from '../features/statements/monthly-closing'
import { downloadVoucherExport, listVouchers } from '../features/vouchers/api/vouchers-api'
import type {
  ListVouchersParams,
  ListVouchersResult,
  VoucherExportParams,
} from '../features/vouchers/api/vouchers-api'
import { VoucherValue } from '../features/vouchers/components/VoucherValue'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { formatQuantitativeCount, isQuantitativeVoucher } from '../features/vouchers/voucher-value'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { describeExportRateLimit } from '../lib/errors/exportRateLimit'
import { formatCentsBRL, formatDate } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import { useListState } from '../hooks/use-list-state'

const STATUS_OPTIONS = [
  { value: 'ISSUED', label: 'Emitido' },
  { value: 'AVAILABLE', label: 'Disponível' },
  { value: 'VALIDATED', label: 'Reservado' },
  { value: 'CONSUMED', label: 'Consumido' },
  { value: 'EXPIRED', label: 'Expirado' },
  { value: 'CANCELLED', label: 'Cancelado' },
  { value: 'BLOCKED', label: 'Bloqueado' },
]

const TH_CLASS = 'px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted'
const TD_CLASS = 'px-6 py-4 text-sm text-text-base'

/**
 * O fuso em que `period` é resolvido no servidor (ver `ListVouchersParams`) —
 * nunca o fuso do navegador. Um uso perto da meia-noite agrupado pelo fuso
 * local pode cair num dia (ou mês) diferente do que o filtro/export do
 * servidor atribui ao mesmo voucher.
 */
const STATEMENT_TIMEZONE = 'America/Sao_Paulo'
const DAY_KEY_FORMATTER = new Intl.DateTimeFormat('en-CA', { timeZone: STATEMENT_TIMEZONE })
const DAY_LABEL_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: STATEMENT_TIMEZONE,
})

/**
 * `yyyy-mm-dd` no fuso do negócio, a partir de um ISO — a chave do
 * agrupamento por dia (task 5.7).
 */
function dayKey(iso: string): string {
  return DAY_KEY_FORMATTER.format(new Date(iso))
}

/** Rótulo `dd/mm/aaaa` no MESMO fuso de `dayKey` — nunca o fuso do navegador. */
function dayLabel(iso: string): string {
  return DAY_LABEL_FORMATTER.format(new Date(iso))
}

interface DayGroup {
  key: string
  label: string
  rows: Voucher[]
  subtotalCents: number
  /**
   * O grupo toca a borda da página (primeira linha de uma página que não é
   * a primeira, ou última linha de uma página com mais depois) — o subtotal
   * pode não ser o do dia inteiro, só o que coube nesta página.
   */
  partial: boolean
}

/**
 * A contagem do rodapé: "N vouchers · Q quantitativos". `totals.count` da API
 * INCLUI os quantitativos, então N os desconta — assim N e Q não se
 * sobrepõem, como no extrato mensal. A parte Q só aparece com Q > 0.
 */
function footerCountLabel(totals: ListVouchersResult['totals']): string {
  if (!totals) return '— vouchers'
  const quantitative = totals.quantitativeCount ?? 0
  const financial = totals.count - quantitative
  const vouchers = `${financial.toLocaleString('pt-BR')} ${financial === 1 ? 'voucher' : 'vouchers'}`
  const quantitativeLabel = formatQuantitativeCount(quantitative)
  return quantitativeLabel ? `${vouchers} · ${quantitativeLabel}` : vouchers
}

/**
 * Um recorte só de quantitativos não tem valor a mostrar: o total vira "—",
 * como a célula de valor do brinde, e nunca "R$ 0,00" (PP-95).
 */
function onlyQuantitative(totals: NonNullable<ListVouchersResult['totals']>): boolean {
  return totals.count > 0 && totals.count === (totals.quantitativeCount ?? 0)
}

/**
 * Agrupa as linhas DA PÁGINA por dia de uso, na ordem em que chegaram (o
 * servidor já ordena por `consumedAt`, então dias consecutivos não se
 * intercalam). Um voucher sem `consumedAt` — o filtro aceita qualquer
 * status, não só CONSUMED — fica fora de qualquer grupo; `undated` os
 * devolve à parte, na ordem original.
 *
 * O subtotal do dia soma só as linhas financeiras: uma referência
 * quantitativa aparece no dia dela, mas não move o subtotal — do mesmo jeito
 * que não move o total do rodapé (`sumCents` vem sem ela do servidor). Um dia
 * só de quantitativos mostra "—" no subtotal, nunca "R$ 0,00".
 *
 * `page` identifica se o primeiro/último grupo pode ser só um PEDAÇO do dia
 * (a outra parte ficou numa página vizinha): o primeiro grupo é parcial
 * quando `offset > 0` (há página anterior, e o dia pode ter começado nela);
 * o último é parcial quando a página não chega ao fim do recorte
 * (`offset + items.length < total`, e o dia pode continuar na próxima).
 */
function groupByDay(
  items: Voucher[],
  page: { offset: number; total: number },
): { groups: DayGroup[]; undated: Voucher[] } {
  const groups: DayGroup[] = []
  const undated: Voucher[] = []
  const indexByKey = new Map<string, number>()

  for (const voucher of items) {
    if (!voucher.consumedAt) {
      undated.push(voucher)
      continue
    }
    const key = dayKey(voucher.consumedAt)
    const cents = isQuantitativeVoucher(voucher) ? 0 : voucher.valueSnapshotCents
    const existingIndex = indexByKey.get(key)
    if (existingIndex === undefined) {
      indexByKey.set(key, groups.length)
      groups.push({
        key,
        label: dayLabel(voucher.consumedAt),
        rows: [voucher],
        subtotalCents: cents,
        partial: false,
      })
    } else {
      groups[existingIndex].rows.push(voucher)
      groups[existingIndex].subtotalCents += cents
    }
  }

  if (groups.length > 0) {
    if (page.offset > 0) groups[0].partial = true
    if (page.offset + items.length < page.total) groups[groups.length - 1].partial = true
  }

  return { groups, undated }
}

function VoucherRow({ voucher, dimmed }: { voucher: Voucher; dimmed?: boolean }) {
  const quantitative = isQuantitativeVoucher(voucher)
  return (
    <tr
      data-slot={quantitative ? 'quantitative-row' : 'voucher-row'}
      className={`hover:bg-primary/5 transition-colors ${
        quantitative ? 'bg-quantitative/5 shadow-[inset_4px_0_0_var(--color-quantitative)]' : ''
      } ${dimmed ? 'opacity-70' : ''}`}
    >
      <td className={`${TD_CLASS} font-mono font-black`}>{voucher.code}</td>
      <td className={`${TD_CLASS} text-text-muted`}>{formatDate(voucher.issuedAt)}</td>
      <td className={`${TD_CLASS} text-text-muted`}>
        {voucher.consumedAt ? formatDate(voucher.consumedAt) : '—'}
      </td>
      <td className={`${TD_CLASS} font-bold`}>
        {voucher.beneficiary?.name ?? voucher.beneficiaryName ?? '—'}
      </td>
      <td className={`${TD_CLASS} font-bold`}>
        {voucher.establishment?.name ?? voucher.establishmentName ?? '—'}
      </td>
      <td className={`${TD_CLASS} font-bold text-right`}>
        <VoucherValue voucher={voucher} />
      </td>
    </tr>
  )
}

export function DetailedStatement() {
  const location = useLocation()
  const list = useListState({
    filters: ['establishment', 'period', 'beneficiaryKind', 'status'],
    // A leitura crônológica pela data de USO é o contrato da tela
    // (extrato-detalhado spec, "ordem crescente de data de uso") — a
    // paginação só entrega isso se a PRÓPRIA consulta ordenar por
    // `consumedAt`; reordenar só a página corrente quebraria entre páginas.
    defaultSort: 'consumedAt',
    defaultLimit: 20,
    // Spec, critério de aceite: abre com os CONSUMIDOS do mês anterior.
    // `initial` (não `defaults` do hook) grava o valor de VERDADE na URL
    // quando ela chega sem status/período — no mount, ou ao renavegar pra
    // esta mesma rota sem desmontar (o item "Extrato Detalhado" no menu,
    // clicado de novo) — e mantém a consulta desligada enquanto isso não
    // acontece (`list.defaultsReady`), pra nunca disparar com `filters`
    // vazio. Limpar Status/Período no painel depois passa a significar
    // "todos os status"/"todo período", como em qualquer outro filtro.
    initial: { status: 'CONSUMED', period: previousMonth() },
  })

  // Record aberto, como em `Vouchers.tsx`: `queryKeys.*.list` indexa por
  // string e um tipo fechado não satisfaz essa assinatura. O tipo do
  // contrato entra na borda, no `listVouchers`, e não aqui.
  const apiParams = useMemo<Record<string, string | number | boolean>>(
    // `view` diz à API que este é o pedido da consulta do extrato detalhado,
    // o que deixa a linha de log (PP-327).
    () => ({ ...list.queryParams, withTotals: true, view: 'detailed_statement' }),
    [list.queryParams],
  )

  const query = useQuery({
    queryKey: queryKeys.vouchers.list(apiParams),
    queryFn: () => listVouchers(apiParams as ListVouchersParams),
    enabled: list.defaultsReady,
  })

  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const totals = query.data?.totals
  const { groups, undated } = useMemo(
    () =>
      groupByDay(items, {
        offset: query.data?.offset ?? 0,
        total: query.data?.total ?? items.length,
      }),
    [items, query.data?.offset, query.data?.total],
  )

  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null)

  const handleExport = async (format: 'pdf' | 'xlsx') => {
    if (exporting) return
    setExporting(format)
    try {
      // O MESMO objeto da query, menos o que o export não aceita — nunca os
      // filtros remontados campo a campo, que divergiriam silenciosamente da
      // lista no dia em que um filtro novo entrar no `useListState` e for
      // esquecido aqui.
      const {
        limit: _limit,
        offset: _offset,
        sort: _sort,
        withTotals: _withTotals,
        view: _view,
        ...exportFilters
      } = apiParams
      await downloadVoucherExport(format, exportFilters as VoucherExportParams)
      notify.success(
        'Download concluído',
        `Extrato detalhado gerado em ${format === 'pdf' ? 'PDF' : 'planilha'}.`,
      )
    } catch (err) {
      // Pela MESMA tradução que a lista usa. Isto mostrava `err.message` cru,
      // e a mensagem do backend é inglesa — o operador lia "The filtered
      // recorte has 25000 rows, above the export's limit of 20000".
      notify.error(
        'Erro no export',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            VOUCHER_EXPORT_ROW_LIMIT_EXCEEDED:
              'O recorte filtrado tem linhas demais para um arquivo só. Estreite o filtro — um período mais curto, ou um parceiro de cada vez — e tente de novo.',
          },
          byStatus: {
            403: 'Seu perfil não tem acesso ao export do extrato detalhado.',
            // O limite de exports por usuário: frase própria, com o tempo de
            // espera — a genérica só fazia o operador clicar de novo (PP-325).
            429: describeExportRateLimit(err),
          },
          fallback: 'Não foi possível gerar o extrato detalhado.',
        }),
      )
    } finally {
      setExporting(null)
    }
  }

  const errorMessage = query.isError
    ? describeApiError(query.error, {
        byStatus: {
          403: 'Seu perfil não tem acesso ao extrato detalhado.',
          400: 'Filtro inválido — confira os campos e tente novamente.',
        },
        byCode: { ...COMMON_API_ERROR_MESSAGES },
        fallback: 'Não foi possível carregar o extrato detalhado.',
      })
    : null

  const showFooter = !query.isPending && !query.isError && items.length > 0

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Extrato Detalhado
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Todos os vouchers do recorte filtrado, como um extrato bancário.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* O atalho só existe com UM parceiro no recorte (o filtro é de seleção
              única, então é presente ou ausente) e só para quem lê a conta: com
              mais de um parceiro, ou nenhum, não há conta a que levar. */}
          {list.filters.establishment && (
            <Can perform="canReviewStatements">
              <Link
                to={accountPath(list.filters.establishment, list.filters.period)}
                state={{
                  backTo: `${location.pathname}${location.search}`,
                  backLabel: 'Voltar ao extrato detalhado',
                }}
                data-slot="partner-account-shortcut"
                className="inline-flex items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm font-black text-primary hover:border-primary transition-colors"
              >
                Ver conta do parceiro
              </Link>
            </Can>
          )}
          <button
            type="button"
            onClick={() => void handleExport('pdf')}
            disabled={exporting !== null}
            className="inline-flex items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm font-black text-text-base hover:border-primary hover:text-primary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
            className="inline-flex items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm font-black text-text-base hover:border-primary hover:text-primary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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

      <ListToolbar
        list={list}
        searchPlaceholder="Pesquisar por código, cliente ou parceiro..."
        advancedFields={[
          {
            type: 'select' as const,
            name: 'establishment',
            label: 'Parceiro',
            searchPlaceholder: 'Buscar parceiro...',
            fetchOptions: async (search: string) => {
              const res = await listEstablishments({
                search: search || undefined,
                limit: PICKER_PAGE_SIZE,
              })
              return { ...res, items: res.items.map((e) => ({ value: e.id, label: e.name })) }
            },
            fetchById: async (id: string) => {
              const establishment = await getEstablishment(id)
              return { value: establishment.id, label: establishment.name }
            },
          },
          { type: 'month', name: 'period', label: 'Período (mês)' },
          {
            type: 'select',
            name: 'beneficiaryKind',
            label: 'Tipo de cliente',
            options: [
              { value: 'COUPLE', label: 'Casal' },
              { value: 'COMPANY', label: 'PJ' },
            ],
          },
          { type: 'select', name: 'status', label: 'Status', options: STATUS_OPTIONS },
        ]}
      />

      <div className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
        {query.isError ? (
          <div className="p-10 text-center">
            <p className="text-sm font-bold text-red-500">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="mt-3 text-sm font-black text-primary cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left">
                <thead className="bg-page/60 border-b border-border">
                  <tr>
                    <th className={TH_CLASS}>Código</th>
                    <th className={TH_CLASS}>Emissão</th>
                    <th className={TH_CLASS}>Uso</th>
                    <th className={TH_CLASS}>Cliente</th>
                    <th className={TH_CLASS}>Parceiro</th>
                    <th className={`${TH_CLASS} text-right`}>Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {query.isPending ? (
                    Array.from({ length: 6 }, (_, i) => (
                      <tr key={i} data-slot="skeleton-row">
                        {Array.from({ length: 6 }, (_col, j) => (
                          <td key={j} className="px-6 py-5">
                            <div className="h-4 rounded-lg bg-border/60 animate-pulse" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : (
                    <>
                      {groups.map((group) => (
                        <Fragment key={group.key}>
                          {group.rows.map((voucher) => (
                            <VoucherRow key={voucher.id} voucher={voucher} />
                          ))}
                          <tr data-slot="day-subtotal" className="bg-page/40">
                            <td
                              colSpan={5}
                              className="px-6 py-2 text-xs font-black text-text-muted uppercase tracking-wide"
                            >
                              Subtotal do dia {group.label}
                              {group.partial && (
                                <span className="ml-2 font-bold text-text-muted/80 normal-case tracking-normal">
                                  (parcial — continua em outra página)
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-2 text-xs font-black text-text-base text-right">
                              {group.rows.every(isQuantitativeVoucher)
                                ? '—'
                                : formatCentsBRL(group.subtotalCents)}
                            </td>
                          </tr>
                        </Fragment>
                      ))}
                      {undated.map((voucher) => (
                        <VoucherRow key={voucher.id} voucher={voucher} dimmed />
                      ))}
                    </>
                  )}
                </tbody>
              </table>
              {!query.isPending && items.length === 0 && (
                <p className="p-10 text-center text-sm font-bold text-text-muted">
                  Nenhum voucher com esses filtros.
                </p>
              )}
            </div>

            {showFooter && (
              <div className="flex flex-col sm:flex-row items-center sm:justify-end gap-4 border-t border-border/60 px-6 py-5 bg-page/40">
                <div className="text-right">
                  <p className="text-xs font-black uppercase tracking-widest text-text-muted">
                    Total do recorte ({footerCountLabel(totals)})
                  </p>
                  <p className="text-2xl font-black text-text-base">
                    {totals?.sumCents !== undefined && !onlyQuantitative(totals)
                      ? formatCentsBRL(totals.sumCents)
                      : '—'}
                  </p>
                </div>
              </div>
            )}

            <PaginationControl
              total={query.data?.total ?? 0}
              page={list.page}
              limit={list.limit}
              onPageChange={list.setPage}
              onLimitChange={list.setLimit}
            />
          </>
        )}
      </div>
    </div>
  )
}
