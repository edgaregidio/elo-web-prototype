import { useMemo, useState } from 'react'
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
import type { ListVouchersParams, VoucherExportParams } from '../features/vouchers/api/vouchers-api'
import {
  ConsumedVouchersTable,
  type ConsumedVoucherColumn,
} from '../features/vouchers/components/ConsumedVouchersTable'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { describeExportRateLimit } from '../lib/errors/exportRateLimit'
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

const COLUMNS: ConsumedVoucherColumn[] = [
  { id: 'code', label: 'Código' },
  { id: 'issuedAt', label: 'Emissão' },
  { id: 'consumedAt', label: 'Uso' },
  { id: 'beneficiary', label: 'Cliente' },
  { id: 'establishment', label: 'Parceiro' },
]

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

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tighter text-text-base">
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
                className="inline-flex items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm font-semibold text-primary hover:border-primary transition-colors"
              >
                Ver conta do parceiro
              </Link>
            </Can>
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
              className="mt-3 text-sm font-semibold text-primary cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        ) : (
          <>
            <ConsumedVouchersTable
              items={items}
              totals={totals}
              offset={query.data?.offset ?? 0}
              total={query.data?.total ?? items.length}
              isPending={query.isPending}
              columns={COLUMNS}
              emptyMessage="Nenhum voucher com esses filtros."
              totalLabel="Total do recorte"
            />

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
