import { Fragment, useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { ListToolbar } from '../components/list/ListToolbar'
import { PaginationControl } from '../components/common/PaginationControl'
import { PICKER_PAGE_SIZE } from '../components/common/Combobox'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { downloadVoucherExport, listVouchers } from '../features/vouchers/api/vouchers-api'
import type { ListVouchersParams, VoucherExportParams } from '../features/vouchers/api/vouchers-api'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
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
 * `yyyy-mm` do mês ANTERIOR ao de `reference` — o padrão da tela.
 *
 * Duplicada de propósito: a versão compartilhada só existe em
 * `features/statements/monthly-closing.ts`, que a PP-73 introduz DEPOIS desta
 * branch na pilha (`feat/pp-73-fechamento-mensal-web` nasce de cima desta).
 * Esta branch precisa compilar e testar sozinha, então a função pequena e pura
 * vem duplicada em vez de criar uma dependência pra frente na pilha; quando a
 * PP-73 entrar na ancestralidade (merge), dá pra trocar por aquele import.
 */
function previousMonth(reference: Date = new Date()): string {
  const year = reference.getFullYear()
  const month = reference.getMonth() // 0-based, então este já É o mês anterior
  const target = month === 0 ? new Date(year - 1, 11, 1) : new Date(year, month - 1, 1)
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`
}

/** `yyyy-mm-dd` em fuso local, a partir de um ISO — a chave do agrupamento por dia (task 5.7). */
function dayKey(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

interface DayGroup {
  key: string
  label: string
  rows: Voucher[]
  subtotalCents: number
}

/**
 * Referência quantitativa: a linha existe para ser CONTADA, nunca somada.
 * Ver `Voucher.quantitativeReferenceSnapshot` — até o PP-94 gravar o
 * carimbo, nenhum voucher responde true e a tela se comporta exatamente
 * como hoje.
 */
function isQuantitativeReference(voucher: Voucher): boolean {
  return voucher.quantitativeReferenceSnapshot === true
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
 * que não move o total do rodapé (`sumCents` vem sem ela do servidor).
 */
function groupByDay(items: Voucher[]): { groups: DayGroup[]; undated: Voucher[] } {
  const groups: DayGroup[] = []
  const undated: Voucher[] = []
  const indexByKey = new Map<string, number>()

  for (const voucher of items) {
    if (!voucher.consumedAt) {
      undated.push(voucher)
      continue
    }
    const key = dayKey(voucher.consumedAt)
    const cents = isQuantitativeReference(voucher) ? 0 : voucher.valueSnapshotCents
    const existingIndex = indexByKey.get(key)
    if (existingIndex === undefined) {
      indexByKey.set(key, groups.length)
      groups.push({
        key,
        label: formatDate(voucher.consumedAt),
        rows: [voucher],
        subtotalCents: cents,
      })
    } else {
      groups[existingIndex].rows.push(voucher)
      groups[existingIndex].subtotalCents += cents
    }
  }

  return { groups, undated }
}

function VoucherRow({ voucher, dimmed }: { voucher: Voucher; dimmed?: boolean }) {
  const quantitative = isQuantitativeReference(voucher)
  return (
    <tr
      data-slot={quantitative ? 'quantitative-row' : 'voucher-row'}
      className={`hover:bg-primary/5 transition-colors ${dimmed ? 'opacity-70' : ''}`}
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
        {quantitative ? (
          <span className="text-xs font-black uppercase tracking-wide text-text-muted">
            Referência quantitativa
          </span>
        ) : (
          formatCentsBRL(voucher.valueSnapshotCents)
        )}
      </td>
    </tr>
  )
}

export function DetailedStatement() {
  const list = useListState({
    filters: ['establishment', 'period', 'beneficiaryKind', 'status'],
    // A leitura crônológica pela data de USO é o contrato da tela
    // (extrato-detalhado spec, "ordem crescente de data de uso") — a
    // paginação só entrega isso se a PRÓPRIA consulta ordenar por
    // `consumedAt`; reordenar só a página corrente quebraria entre páginas.
    defaultSort: 'consumedAt',
    defaultLimit: 20,
  })

  /**
   * Spec, critério de aceite: abre com os CONSUMIDOS do mês anterior. Grava o
   * default UMA VEZ na própria URL, em vez de usar `defaults` do
   * `useListState` — que funde "ausente" com "valor padrão" (mesmo `name` pra
   * `searchParams.get(name) ?? defaults[name]` e pra `setFilter`'s guarda de
   * remoção). Com `defaults`, limpar Status/Período no painel — ou no chip —
   * não escreve nada na URL pra remover, e o filtro volta sozinho ao default:
   * um X que não limpa nada. Gravando o valor de verdade na primeira
   * renderização sem período/status na URL, limpar depois volta a significar
   * "todos os status"/"todo período", como em qualquer outro filtro daqui.
   */
  useEffect(() => {
    if (!list.filters.status) list.setFilter('status', 'CONSUMED')
    if (!list.filters.period) list.setFilter('period', previousMonth())
    // Só no mount: list.filters mudar depois (o usuário limpando de propósito)
    // não deve reacionar o default.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Record aberto, como em `Vouchers.tsx`: `queryKeys.*.list` indexa por
  // string e um tipo fechado não satisfaz essa assinatura. O tipo do
  // contrato entra na borda, no `listVouchers`, e não aqui.
  const apiParams = useMemo<Record<string, string | number | boolean>>(
    () => ({ ...list.queryParams, withTotals: true }),
    [list.queryParams],
  )

  const query = useQuery({
    queryKey: queryKeys.vouchers.list(apiParams),
    queryFn: () => listVouchers(apiParams as ListVouchersParams),
  })

  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const totals = query.data?.totals
  const { groups, undated } = useMemo(() => groupByDay(items), [items])

  const handleExport = async (format: 'pdf' | 'xlsx') => {
    // O recorte, nunca a paginação: `list.filters` é exatamente o que os
    // filtros da tela aplicaram, e o arquivo cobre o filtro inteiro.
    const exportFilters: VoucherExportParams = {
      establishment: list.filters.establishment,
      beneficiaryKind: list.filters.beneficiaryKind as VoucherExportParams['beneficiaryKind'],
      status: list.filters.status,
      period: list.filters.period,
      search: apiParams.search as string | undefined,
    }
    try {
      await downloadVoucherExport(format, exportFilters)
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
          },
          fallback: 'Não foi possível gerar o extrato detalhado.',
        }),
      )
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

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleExport('pdf')}
            className="inline-flex items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm font-black text-text-base hover:border-primary hover:text-primary transition-colors cursor-pointer"
          >
            <Download size={18} /> PDF
          </button>
          <button
            type="button"
            onClick={() => void handleExport('xlsx')}
            className="inline-flex items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm font-black text-text-base hover:border-primary hover:text-primary transition-colors cursor-pointer"
          >
            <Download size={18} /> Planilha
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
                            </td>
                            <td className="px-6 py-2 text-xs font-black text-text-base text-right">
                              {formatCentsBRL(group.subtotalCents)}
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
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-border/60 px-6 py-5 bg-page/40">
                <div className="text-sm text-text-muted font-bold">
                  {totals && totals.quantitativeCount > 0 && (
                    <span>
                      {totals.quantitativeCount} voucher(s) de referência quantitativa (sem valor),
                      contados à parte.
                    </span>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs font-black uppercase tracking-widest text-text-muted">
                    Total do recorte ({totals?.count ?? '—'} vouchers)
                  </p>
                  <p className="text-2xl font-black text-text-base">
                    {totals?.sumCents !== undefined ? formatCentsBRL(totals.sumCents) : '—'}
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
