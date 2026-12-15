import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { FileText, Mail, Plus, Ticket } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { PageHeader } from '../components/@core/PageHeader'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { LIST_IDS } from '../components/list/list-ids'
import { ListToolbar } from '../components/list/ListToolbar'
import { PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { StatusBadge } from '../components/list/StatusBadge'
import { TruncatedText } from '../components/list/TruncatedText'
import { usePermission } from '../features/auth/hooks/use-permission'
import { useWorkContext } from '../features/context/use-work-context'
import type { Beneficiary } from '../features/beneficiaries/types/beneficiary.types'
import { normalizeCouplePhoneToE164 } from '../features/beneficiaries/types/couple-phone'
import { BENEFICIARY_KIND_LABELS } from '../features/beneficiaries/types/beneficiary.types'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { listVouchers } from '../features/vouchers/api/vouchers-api'
import { downloadVoucherTicket } from '../features/vouchers/download-voucher-ticket'
import type { ListVouchersParams } from '../features/vouchers/api/vouchers-api'
import { canIssueDirectly as canIssueDirectlyFor } from '../features/vouchers/can-issue-directly'
import { SendVoucherEmailModal } from '../features/vouchers/components/SendVoucherEmailModal'
import { VoucherCode } from '../features/vouchers/components/VoucherCode'
import { IssueVoucherModal } from '../features/vouchers/components/IssueVoucherModal'
import {
  COURTESY_LABEL,
  QuantitativeBadge,
} from '../features/vouchers/components/QuantitativeBadge'
import { isQuantitativeVoucher } from '../features/vouchers/voucher-value'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import {
  VOUCHER_STATUS_BADGE,
  isConsumedStatus,
  isRenderableStatus,
  VOUCHER_CANCEL_REASON_LABELS,
} from '../features/vouchers/voucher-status'
import { formatCentsBRL, formatDate } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import { useListState } from '../hooks/use-list-state'

/**
 * PP-415: a aba "Disponíveis" precisa pedir os DOIS status com esse rótulo
 * na lista (`VOUCHER_STATUS_BADGE`) — ISSUED e AVAILABLE —, não só o
 * segundo. A aba/URL continua um valor só; a tradução pra vários `status=`
 * na API fica isolada aqui.
 */
const STATUS_TAB_TO_API: Record<string, string[]> = { AVAILABLE: ['ISSUED', 'AVAILABLE'] }

interface VoucherRowActionsProps {
  voucher: Voucher
  canIssueVouchers: boolean
  onSendEmail: (voucher: Voucher) => void
}

function VoucherRowActions({ voucher, canIssueVouchers, onSendEmail }: VoucherRowActionsProps) {
  const renderable = isRenderableStatus(voucher.status)
  return (
    <div className="inline-flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
      {canIssueVouchers && (
        <button
          type="button"
          onClick={() => void downloadVoucherTicket(voucher)}
          disabled={!renderable}
          title={
            renderable
              ? 'Baixar ticket em PDF'
              : 'PDF disponível somente para status emitido/disponível'
          }
          aria-label={
            renderable
              ? 'Baixar ticket em PDF'
              : 'PDF disponível somente para status emitido/disponível'
          }
          className={`rounded-xl border p-2 transition-colors cursor-pointer ${
            renderable
              ? 'border-border text-text-muted hover:border-primary hover:text-primary'
              : 'border-border/40 text-text-muted/40 cursor-not-allowed'
          }`}
        >
          <FileText size={18} />
        </button>
      )}

      {canIssueVouchers && (
        <button
          type="button"
          onClick={() => onSendEmail(voucher)}
          disabled={!renderable}
          title={
            renderable
              ? 'Enviar ticket do voucher por e-mail'
              : 'Apenas vouchers disponíveis/emitidos podem ser enviados'
          }
          aria-label={
            renderable
              ? 'Enviar ticket do voucher por e-mail'
              : 'Apenas vouchers disponíveis/emitidos podem ser enviados'
          }
          className={`rounded-xl border p-2 transition-colors cursor-pointer ${
            renderable
              ? 'border-border text-text-muted hover:border-primary hover:text-primary'
              : 'border-border/40 text-text-muted/40 cursor-not-allowed'
          }`}
        >
          <Mail size={18} />
        </button>
      )}
    </div>
  )
}

/**
 * Os únicos valores de `?valueType=` (filtro "Tipo de valor", PP-95). Um valor
 * fora da lista (link velho, URL editada à mão) é descartado pelo próprio
 * `useListState` via `filterOptions`: não chega a `queryParams` nem conta em
 * "Filtros · N" — sem isso, a tela diria "1 filtro ativo" enquanto `apiParams`
 * ignorava o valor e listava todos os vouchers. Constante de módulo para o
 * objeto não mudar de identidade a cada render.
 */
const VALUE_TYPE_OPTIONS = [
  { value: 'financial', label: 'Com valor' },
  // Decisão do dono (31/10): "Cortesia" em toda a web.
  { value: 'quantitative', label: COURTESY_LABEL },
] as const
const VOUCHER_FILTER_OPTIONS = {
  valueType: VALUE_TYPE_OPTIONS.map((option) => option.value),
  // PP-415: BLOCKED nunca é gravado no sistema — um valor fora desta lista
  // (filtro persistido antigo, link antigo, URL editada) cai no default.
  status: ['ALL', 'AVAILABLE', 'VALIDATED', 'CONSUMED', 'EXPIRED', 'CANCELLED'],
}

/** `2026-03` → `03/2026`, como o mês aparece no resto da tela. */
function formatPeriodLabel(period: string): string {
  const [year, month] = period.split('-')
  return `${month}/${year}`
}

const INVALID_PHONE_MESSAGE = 'Informe um celular brasileiro com DDD, ex.: (62) 99999-9999.'

export function Vouchers() {
  const { user, hasPermission } = usePermission()
  const canIssueVouchers = hasPermission('canIssueVouchers')
  const navigate = useNavigate()
  // PP-147: o gate de casal (Pagana) caiu — qualquer conta central com
  // canIssueVouchers emite casal. PJ ainda exige canGenerateCorporateGifts
  // (a API responde 403 desde o PP-489); o modal e a lista de beneficiários
  // aplicam essa regra.
  const canIssueDirectly = canIssueDirectlyFor(user, canIssueVouchers)
  const { period, setPeriod } = useWorkContext()

  // Um link antigo com `?period=` (o filtro avançado desta tela antes do
  // cabeçalho de contexto) é traduzido para `?periodo=` pelo
  // `WorkContextProvider`, na mesma correção que normaliza o resto da URL.

  // Estado do Modal de Envio por E-mail
  const [emailModalVoucher, setEmailModalVoucher] = useState<Voucher | null>(null)

  // Estado do Modal de Novo Voucher (Pagana)
  const [showIssueModal, setShowIssueModal] = useState(false)

  const list = useListState({
    filters: [
      'status',
      'establishment',
      'beneficiaryKind',
      'email',
      'telefone',
      'valueType',
      'issuedFrom',
      'issuedTo',
      'consumedFrom',
      'consumedTo',
    ],
    defaults: { status: 'AVAILABLE' },
    quickFilters: ['status'],
    defaultSort: '-issuedAt',
    // PP-415: BLOCKED nunca é gravado no sistema (não existe chamador de
    // `block()`) — um valor fora desta lista (sessão antiga com o filtro
    // persistido do PP-207, link antigo, URL editada à mão) é tratado como
    // ausente e cai no default, em vez de prender a tela numa aba que
    // sempre volta vazia.
    filterOptions: VOUCHER_FILTER_OPTIONS,
  })

  // O sentinela 'ALL' existe só para a UI (tab "Todos" precisa de um valor
  // explícito para vencer o default 'AVAILABLE'); a API não conhece esse
  // valor — ausência do param já significa "todos os status". O período não
  // é filtro próprio desta tela: `?periodo=` do contexto de trabalho (PP-98,
  // cabeçalho) é a única fonte — sem um segundo `?period=` local.
  // `email` e `telefone` são as chaves da URL; a API os chama de
  // `beneficiaryEmail`/`beneficiaryPhone` (PP-598) e só entende o telefone em
  // E.164. Um telefone que não normaliza (vindo de uma URL compartilhada, já
  // que o painel não o deixa chegar lá) não vai à API: a consulta fica parada
  // e o erro aparece acima da lista.
  const rawPhone = list.filters.telefone?.trim()
  const phoneE164 = rawPhone ? normalizeCouplePhoneToE164(rawPhone) : null
  const phoneInvalid = Boolean(rawPhone) && phoneE164 === null

  // `valueType` é o nome do filtro "Tipo de valor" na URL (sem valor =
  // "Todos"); a API recebe o booleano `quantitative`.
  const apiParams = useMemo(() => {
    const { status, valueType, email, telefone, ...rest } = list.queryParams
    const params: ListVouchersParams = { ...rest }
    if (status !== undefined && status !== 'ALL') {
      params.status =
        typeof status === 'string' && status in STATUS_TAB_TO_API
          ? STATUS_TAB_TO_API[status]
          : String(status)
    }
    // Um limite explícito de EMISSÃO substitui o `period` na API (que, para
    // CANCELLED, lê a emissão): aí o mês não vira intervalo de cancelamento.
    // Limite de consumo não substitui nada — soma-se ao intervalo.
    const hasExplicitBound = Boolean(params.issuedFrom || params.issuedTo)
    if (period && status === 'CANCELLED' && !hasExplicitBound) {
      // A API lê `period` pela data de EMISSÃO para CANCELLED (só CONSUMED
      // ganha a coluna própria): um voucher emitido em setembro e cancelado
      // em outubro sumiria de outubro. O mês vira o intervalo de cancelamento,
      // meio-aberto em UTC como o `monthRange` da API.
      const [year, month] = period.split('-').map(Number)
      params.cancelledFrom = new Date(Date.UTC(year, month - 1, 1)).toISOString()
      params.cancelledTo = new Date(Date.UTC(year, month, 1)).toISOString()
      if (params.sort === '-issuedAt') params.sort = '-cancelledAt'
    } else if (period) {
      params.period = period
    }
    if (valueType === 'quantitative') params.quantitative = true
    if (valueType === 'financial') params.quantitative = false
    if (typeof email === 'string' && email.trim()) params.beneficiaryEmail = email.trim()
    // Telefone inválido não vai à API (a consulta fica parada), mas o valor entra na
    // chave: sem ele a chave seria a da lista sem filtro e o cache mostraria as
    // linhas sem filtro sob o aviso de telefone inválido.
    if (typeof telefone === 'string' && telefone.trim()) {
      params.beneficiaryPhone = phoneE164 ?? telefone.trim()
    }
    return params
  }, [list.queryParams, period, phoneE164])

  const vouchersQuery = useQuery({
    queryKey: queryKeys.vouchers.list({ ...apiParams }),
    queryFn: () => listVouchers(apiParams),
    enabled: !phoneInvalid,
  })

  const handleVoucherIssued = (voucher: Voucher, beneficiary: Beneficiary) => {
    notify.success(
      'Voucher emitido com sucesso!',
      `Voucher #${voucher.code ?? voucher.id.slice(0, 8)} gerado para ${beneficiary.name}.`,
    )
  }

  const handleOpenIssueModal = () => {
    if (!canIssueDirectly) {
      notify.error('Acesso restrito', 'Sua conta não pode emitir vouchers diretamente.')
      return
    }
    setShowIssueModal(true)
  }

  const columns = useMemo<ColumnDef<Voucher, unknown>[]>(
    () => [
      {
        id: 'voucher',
        header: 'Voucher',
        meta: { sortKey: 'code', cardRole: 'title', priority: 'high' },
        cell: ({ row }) => {
          const v = row.original
          const consumed = isConsumedStatus(v.status)
          return (
            <div className="flex items-center gap-3">
              <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Ticket size={18} />
              </div>
              <div>
                <VoucherCode
                  code={v.code}
                  to={`/vouchers/${v.id}`}
                  className="font-semibold text-text-base"
                />
                <p className="text-xs font-medium text-text-muted">
                  Emitido em: {formatDate(v.issuedAt)}
                </p>
                {consumed ? (
                  <p className="text-xs font-bold text-green-600">
                    {/* CONSUMED sem data: o espelhado do TSE que nasceu baixado
                        (sem consume()); "—" pareceria dado faltando. */}
                    Utilizado em: {v.consumedAt ? formatDate(v.consumedAt) : 'Não registrado'}
                  </p>
                ) : (
                  <p className="text-xs font-medium text-text-muted">
                    Expira em: {formatDate(v.expiresAt)}
                  </p>
                )}
              </div>
            </div>
          )
        },
      },
      {
        id: 'beneficiary',
        header: 'Beneficiário',
        // PP-425: a API ordena por esse campo desde PP-414. O PP-320 (Done)
        // entrou sem coluna nova: valor, parceiro, emissão, uso e validade
        // seguem dentro das células `voucher`/`benefit`, então só Beneficiário
        // e Benefício recebem sortKey. Ordenar pelas demais exige colunas
        // próprias (tarefa de redesenho à parte).
        meta: { sortKey: 'beneficiary.name' },
        cell: ({ row }) => {
          const v = row.original
          return (
            <div className="min-w-0">
              <TruncatedText
                value={v.beneficiary?.name ?? v.beneficiaryName ?? '—'}
                className="text-sm font-bold text-text-base"
              />
              {v.beneficiaryKind && (
                <p className="text-xs font-semibold text-text-muted">
                  {BENEFICIARY_KIND_LABELS[v.beneficiaryKind]}
                </p>
              )}
            </div>
          )
        },
      },
      {
        id: 'benefit',
        header: 'Benefício',
        // Secundário à identificação da linha (código/beneficiário/status já
        // bastam pra triagem): some primeiro em telas estreitas (PP-470).
        // PP-425: ordenável pelo cabeçalho (chave da API desde PP-414).
        meta: { priority: 'low', sortKey: 'benefit.name' },
        cell: ({ row }) => {
          const v = row.original
          const benefitName = v.benefit?.name ?? v.benefitName ?? 'Benefício'
          const partnerName = v.establishment?.name ?? v.establishmentName
          const label = partnerName ? `${benefitName} [${partnerName}]` : benefitName
          return (
            <div>
              <TruncatedText value={label} className="text-sm font-bold text-text-base" />
              {/* PP-320: valor agrupado aqui (não em coluna própria) — a
                  tabela já ocupa a largura disponível, e isto só cresce a
                  altura da célula, nunca a largura. Sem valor (cortesia)
                  mostra "—", nunca "R$ 0,00"; o selo "Cortesia" fica
                  na coluna Status (PP-25), uma vez só. */}
              <div className="mt-1">
                {isQuantitativeVoucher(v) ? (
                  <span className="text-sm font-semibold text-text-muted">—</span>
                ) : (
                  <span className="text-sm font-semibold text-primary">
                    {formatCentsBRL(v.valueSnapshotCents)}
                  </span>
                )}
              </div>
            </div>
          )
        },
      },
      {
        id: 'status',
        header: 'Status',
        meta: { sortKey: 'status', cardRole: 'highlight' },
        cell: ({ row }) => {
          const badge = VOUCHER_STATUS_BADGE[row.original.status] ?? {
            tone: 'slate' as const,
            label: row.original.status,
          }
          const cancellation = row.original.cancellation
          // `span` com `flex` (caixa de bloco), não `div`: no cartão (ListCard,
          // PP-469) a célula de destaque vai dentro de um `span`, e na tabela
          // continua se comportando como bloco dentro do `td`.
          // A lista não tem coluna de valor: o selo quantitativo vem abaixo do de status.
          return (
            <span className="flex flex-col items-start gap-1">
              <StatusBadge tone={badge.tone} label={badge.label} />
              {isQuantitativeVoucher(row.original) && <QuantitativeBadge />}
              {cancellation && (
                // `font-normal`: no cartão (ListCard, PP-469) a célula de
                // destaque herda `font-bold` da linha; o motivo fica discreto.
                <span className="text-[10px] font-normal text-text-muted">
                  {VOUCHER_CANCEL_REASON_LABELS[cancellation.reason] ?? cancellation.reason}
                </span>
              )}
            </span>
          )
        },
      },
      {
        id: 'actions',
        header: 'Ações',
        meta: { align: 'right', essential: true, cardRole: 'actions' },
        cell: ({ row }) => (
          <VoucherRowActions
            voucher={row.original}
            canIssueVouchers={canIssueVouchers}
            onSendEmail={(voucher) => {
              setEmailModalVoucher(voucher)
            }}
          />
        ),
      },
    ],
    [canIssueVouchers],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Vouchers' }]}
        title="Vouchers"
        subtitle="Acompanhe e consulte a listagem de vouchers emitidos na GAV Resorts."
        primaryAction={
          canIssueDirectly && (
            <button
              type="button"
              onClick={handleOpenIssueModal}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-hover transition-colors"
            >
              <Plus size={18} /> Novo Voucher
            </button>
          )
        }
      />

      <ListToolbar
        list={list}
        searchPlaceholder="Pesquisar por código, código do brinde, benefício, beneficiário ou parceiro..."
        // O período do cabeçalho também filtra esta lista: conta, aparece como
        // chip e sai no "Limpar", junto com os filtros da própria tela.
        externalFilters={
          period
            ? [
                {
                  key: 'periodo',
                  label: 'Período',
                  value: formatPeriodLabel(period),
                  clear: () => setPeriod(null),
                },
              ]
            : []
        }
        quickFilters={
          <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl overflow-x-auto">
            {[
              { id: 'ALL', label: 'Todos' },
              { id: 'AVAILABLE', label: 'Disponíveis' },
              { id: 'VALIDATED', label: 'Reservados' },
              { id: 'CONSUMED', label: 'Consumidos' },
              { id: 'EXPIRED', label: 'Expirados' },
              { id: 'CANCELLED', label: 'Cancelados' },
            ].map((tab) => {
              const isActive = (list.filters.status ?? 'AVAILABLE') === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => list.setFilter('status', tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    isActive ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        }
        advancedFields={[
          {
            type: 'select' as const,
            name: 'establishment',
            label: 'Estabelecimento',
            searchPlaceholder: 'Buscar estabelecimento...',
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
          {
            type: 'select',
            name: 'beneficiaryKind',
            label: 'Tipo de beneficiário',
            options: [
              { value: 'COUPLE', label: 'Casal' },
              { value: 'COMPANY', label: 'PJ' },
            ],
          },
          {
            type: 'select',
            name: 'valueType',
            label: 'Tipo de valor',
            options: [...VALUE_TYPE_OPTIONS],
          },
          {
            type: 'text',
            name: 'email',
            label: 'E-mail do casal',
            placeholder: 'parte do e-mail',
          },
          {
            type: 'text',
            name: 'telefone',
            label: 'Telefone do casal',
            placeholder: '(62) 99999-9999',
            validate: (value) => (normalizeCouplePhoneToE164(value) ? null : INVALID_PHONE_MESSAGE),
          },
          { type: 'date', name: 'issuedFrom', label: 'Emitido de' },
          { type: 'date', name: 'issuedTo', label: 'Emitido até' },
          { type: 'date', name: 'consumedFrom', label: 'Consumido de' },
          { type: 'date', name: 'consumedTo', label: 'Consumido até' },
        ]}
      />

      {phoneInvalid && (
        <p role="alert" className="text-sm font-bold text-red-500">
          Telefone do casal inválido: {INVALID_PHONE_MESSAGE}
        </p>
      )}

      <DataTable
        columns={columns}
        listId={LIST_IDS.vouchers}
        data={vouchersQuery.data?.items ?? []}
        total={vouchersQuery.data?.total ?? 0}
        list={list}
        isPending={vouchersQuery.isPending && !phoneInvalid}
        isError={vouchersQuery.isError}
        onRetry={() => void vouchersQuery.refetch()}
        onRowClick={(v) => navigate(`/vouchers/${v.id}`)}
        emptyMessage="Nenhum voucher com esses filtros."
      />

      {emailModalVoucher && (
        <SendVoucherEmailModal
          voucher={emailModalVoucher}
          onClose={() => setEmailModalVoucher(null)}
        />
      )}

      {/* Modal de Novo Voucher (Pagana) — o mesmo de "Emitir Voucher" em Beneficiários */}
      {showIssueModal && (
        <IssueVoucherModal
          onClose={() => setShowIssueModal(false)}
          onIssued={handleVoucherIssued}
        />
      )}
    </div>
  )
}
