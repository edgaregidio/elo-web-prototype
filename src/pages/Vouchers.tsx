import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { FileText, Mail, Plus, Ticket } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { PageHeader } from '../components/@core/PageHeader'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { ListToolbar } from '../components/list/ListToolbar'
import { PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { StatusBadge } from '../components/list/StatusBadge'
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
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { VOUCHER_STATUS_BADGE } from '../features/vouchers/voucher-status-badge'
import { isConsumedStatus, isRenderableStatus } from '../features/vouchers/voucher-status'
import { formatDate } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import { useListState } from '../hooks/use-list-state'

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

/** `2026-03` → `03/2026`, como o mês aparece no resto da tela. */
function formatPeriodLabel(period: string): string {
  const [year, month] = period.split('-')
  return `${month}/${year}`
}

const INVALID_PHONE_MESSAGE = 'Informe um celular brasileiro com DDD, ex.: (62) 99999-9999.'

export function Vouchers() {
  const { user, hasPermission, isPagana } = usePermission()
  const canIssueVouchers = hasPermission('canIssueVouchers')
  const navigate = useNavigate()
  // Casal só a Pagana emite (ver BeneficiaryList.tsx); central sem
  // `canGenerateCorporateGifts` também não emite PJ — sem nenhum dos dois,
  // o botão "Novo Voucher" não teria o que abrir.
  const canIssueDirectly =
    canIssueDirectlyFor(user, canIssueVouchers) &&
    (isPagana || hasPermission('canGenerateCorporateGifts'))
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
      'issuedFrom',
      'issuedTo',
      'consumedFrom',
      'consumedTo',
    ],
    defaults: { status: 'AVAILABLE' },
    quickFilters: ['status'],
    defaultSort: '-issuedAt',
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

  const apiParams = useMemo(() => {
    const { email, telefone, ...params } = list.queryParams
    if (params.status === 'ALL') delete params.status
    if (period) params.period = period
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
    queryKey: queryKeys.vouchers.list(apiParams),
    queryFn: () => listVouchers(apiParams as ListVouchersParams),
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
        meta: { sortKey: 'code' },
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
                  className="font-black text-text-base"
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
        cell: ({ row }) => {
          const v = row.original
          return (
            <div>
              <p className="text-sm font-bold text-text-base">
                {v.beneficiary?.name ?? v.beneficiaryName ?? '—'}
              </p>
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
        cell: ({ row }) => {
          const v = row.original
          const benefitName = v.benefit?.name ?? v.benefitName ?? 'Benefício'
          const partnerName = v.establishment?.name ?? v.establishmentName
          return (
            <span className="text-sm font-bold text-text-base">
              {benefitName}
              {partnerName && <span className="text-text-muted"> [{partnerName}]</span>}
            </span>
          )
        },
      },
      {
        id: 'status',
        header: 'Status',
        meta: { sortKey: 'status' },
        cell: ({ row }) => {
          const badge = VOUCHER_STATUS_BADGE[row.original.status] ?? {
            tone: 'slate' as const,
            label: row.original.status,
          }
          return <StatusBadge tone={badge.tone} label={badge.label} />
        },
      },
      {
        id: 'actions',
        header: 'Ações',
        meta: { align: 'right' },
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
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
            >
              <Plus size={18} /> Novo Voucher
            </button>
          )
        }
      />

      <ListToolbar
        list={list}
        searchPlaceholder="Pesquisar por código, benefício, beneficiário ou parceiro..."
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
              { id: 'CONSUMED', label: 'Consumidos' },
              { id: 'EXPIRED', label: 'Expirados' },
              { id: 'BLOCKED', label: 'Bloqueados' },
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
