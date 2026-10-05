import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, Copy, FileText, Mail, Plus, Ticket, X } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { PageHeader } from '../components/@core/PageHeader'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { ListToolbar } from '../components/list/ListToolbar'
import { PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { StatusBadge, type BadgeTone } from '../components/list/StatusBadge'
import { usePermission } from '../features/auth/hooks/use-permission'
import { useWorkContext } from '../features/context/use-work-context'
import { isValidPeriod } from '../features/context/current-period'
import { PERIOD_PARAM } from '../features/context/context-params'
import type { Beneficiary } from '../features/beneficiaries/types/beneficiary.types'
import { BENEFICIARY_KIND_LABELS } from '../features/beneficiaries/types/beneficiary.types'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import {
  downloadVoucherPdf,
  listVouchers,
  sendVoucherEmail,
} from '../features/vouchers/api/vouchers-api'
import type { ListVouchersParams } from '../features/vouchers/api/vouchers-api'
import { canIssueDirectly as canIssueDirectlyFor } from '../features/vouchers/can-issue-directly'
import { IssueVoucherModal } from '../features/vouchers/components/IssueVoucherModal'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { formatDate } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import { useEscapeKey } from '../hooks/use-escape-key'
import { useListState } from '../hooks/use-list-state'

const VOUCHER_STATUS_BADGE: Record<string, { tone: BadgeTone; label: string }> = {
  ISSUED: { tone: 'green', label: 'Disponível' },
  AVAILABLE: { tone: 'green', label: 'Disponível' },
  VALIDATED: { tone: 'amber', label: 'Consumido' },
  CONSUMED: { tone: 'amber', label: 'Consumido' },
  EXPIRED: { tone: 'red', label: 'Expirado' },
  CANCELLED: { tone: 'red', label: 'Bloqueado' },
  BLOCKED: { tone: 'red', label: 'Bloqueado' },
}

interface VoucherRowActionsProps {
  voucher: Voucher
  isPagana: boolean
  canIssueVouchers: boolean
  onSendEmail: (voucher: Voucher) => void
}

function VoucherRowActions({
  voucher,
  isPagana,
  canIssueVouchers,
  onSendEmail,
}: VoucherRowActionsProps) {
  const renderable = voucher.status === 'ISSUED' || voucher.status === 'AVAILABLE'
  return (
    <div className="inline-flex items-center gap-2">
      {isPagana && (
        <button
          type="button"
          onClick={async () => {
            try {
              await downloadVoucherPdf(
                voucher.id,
                `voucher-${voucher.code || voucher.id.slice(0, 8)}.pdf`,
              )
              notify.success('Download concluído', 'PDF gerado com sucesso.')
            } catch (err: any) {
              notify.error('Erro no PDF', err?.message || 'Falha ao baixar o PDF.')
            }
          }}
          disabled={!renderable}
          title={
            renderable
              ? 'Baixar ticket em PDF (Pagana)'
              : 'PDF disponível somente para status emitido/disponível'
          }
          aria-label={
            renderable
              ? 'Baixar ticket em PDF (Pagana)'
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

export function Vouchers() {
  const { user, isPagana, hasPermission } = usePermission()
  const canIssueVouchers = hasPermission('canIssueVouchers')
  const canIssueDirectly = canIssueDirectlyFor(user, canIssueVouchers)
  const { period } = useWorkContext()
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null)

  // Link antigo com `?period=` (o filtro avançado desta tela antes do
  // cabeçalho de contexto, PP-98, unificar em `?periodo=`): traduz uma vez,
  // numa escrita só (ela some e `?periodo=` aparece), em vez de a URL antiga
  // ser lida silenciosamente como "nenhum filtro" — o favorito/link
  // compartilhado passava a mostrar todos os períodos, sem aviso.
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    const legacy = searchParams.get('period')
    if (legacy === null) return
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('period')
        if (isValidPeriod(legacy) && !next.has(PERIOD_PARAM)) next.set(PERIOD_PARAM, legacy)
        return next
      },
      { replace: true },
    )
    // Só na montagem: `searchParams` mudaria a cada navegação e reabriria a migração.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Estado do Modal de Envio por E-mail
  const [emailModalVoucher, setEmailModalVoucher] = useState<Voucher | null>(null)
  const [overrideEmail, setOverrideEmail] = useState('')

  // Estado do Modal de Novo Voucher (Pagana)
  const [showIssueModal, setShowIssueModal] = useState(false)

  useEscapeKey(() => setEmailModalVoucher(null), !!emailModalVoucher)

  const list = useListState({
    filters: [
      'status',
      'establishment',
      'beneficiaryKind',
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
  const apiParams = useMemo(() => {
    const params = { ...list.queryParams }
    if (params.status === 'ALL') delete params.status
    if (period) params.period = period
    return params
  }, [list.queryParams, period])

  const vouchersQuery = useQuery({
    queryKey: queryKeys.vouchers.list(apiParams),
    queryFn: () => listVouchers(apiParams as ListVouchersParams),
  })

  const sendEmailMutation = useMutation({
    mutationFn: sendVoucherEmail,
    onSuccess: (_data, variables) => {
      const codeOrId = emailModalVoucher?.code || variables.voucherId.slice(0, 8)
      notify.success('E-mail enfileirado!', `O voucher ${codeOrId} foi enfileirado para envio.`)
      setEmailModalVoucher(null)
      setOverrideEmail('')
    },
    onError: (err) => {
      notify.error(
        'Erro no envio',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            BENEFICIARY_HAS_NO_EMAIL:
              'O beneficiário não possui e-mail cadastrado. Informe um e-mail alternativo.',
            VOUCHER_NOT_RENDERABLE:
              'Este voucher não está em um status que permite envio (somente ISSUED ou AVAILABLE).',
          },
          byStatus: {
            403: 'Seu usuário não tem permissão para enviar este voucher.',
            404: 'Este voucher não existe mais. Atualize a lista.',
          },
          fallback: 'Não foi possível enviar o e-mail do voucher.',
        }),
      )
    },
  })

  const handleVoucherIssued = (voucher: Voucher, beneficiary: Beneficiary) => {
    notify.success(
      'Voucher emitido com sucesso!',
      `Voucher #${voucher.code || voucher.id.slice(0, 8)} gerado para ${beneficiary.name}.`,
    )
  }

  const handleOpenIssueModal = () => {
    if (!canIssueDirectly) {
      notify.error('Acesso restrito', 'Sua conta não pode emitir vouchers diretamente.')
      return
    }
    setShowIssueModal(true)
  }

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCodeId(id)
      notify.success(
        'Código copiado!',
        `O voucher ${code} foi copiado para a área de transferência.`,
      )
      setTimeout(() => setCopiedCodeId(null), 2000)
    } catch {
      notify.error('Erro ao copiar', 'Não foi possível copiar o código do voucher.')
    }
  }

  const columns = useMemo<ColumnDef<Voucher, unknown>[]>(
    () => [
      {
        id: 'voucher',
        header: 'Voucher',
        meta: { sortKey: 'code' },
        cell: ({ row }) => {
          const v = row.original
          const code = v.code || v.id.slice(0, 8)
          const consumed = v.status === 'VALIDATED' || v.status === 'CONSUMED'
          return (
            <div className="flex items-center gap-3">
              <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Ticket size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2 font-mono font-black text-text-base">
                  <span>{code}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(v.id, code)}
                    className="p-1 hover:bg-input rounded-lg transition-colors text-text-muted hover:text-text-base cursor-pointer"
                    title="Copiar código"
                    aria-label="Copiar código"
                  >
                    {copiedCodeId === v.id ? (
                      <Check size={14} className="text-green-500" />
                    ) : (
                      <Copy size={14} />
                    )}
                  </button>
                </div>
                <p className="text-xs font-medium text-text-muted">
                  Emitido em: {formatDate(v.issuedAt)}
                </p>
                {consumed ? (
                  <p className="text-xs font-bold text-green-600">
                    Utilizado em: {formatDate(v.validatedAt)}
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
            isPagana={isPagana}
            canIssueVouchers={canIssueVouchers}
            onSendEmail={(voucher) => {
              setEmailModalVoucher(voucher)
              setOverrideEmail('')
            }}
          />
        ),
      },
    ],
    [copiedCodeId, canIssueVouchers, isPagana],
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
          { type: 'date', name: 'issuedFrom', label: 'Emitido de' },
          { type: 'date', name: 'issuedTo', label: 'Emitido até' },
          { type: 'date', name: 'consumedFrom', label: 'Consumido de' },
          { type: 'date', name: 'consumedTo', label: 'Consumido até' },
        ]}
      />

      <DataTable
        columns={columns}
        data={vouchersQuery.data?.items ?? []}
        total={vouchersQuery.data?.total ?? 0}
        list={list}
        isPending={vouchersQuery.isPending}
        isError={vouchersQuery.isError}
        onRetry={() => void vouchersQuery.refetch()}
        emptyMessage="Nenhum voucher com esses filtros."
      />

      {/* Modal de Confirmação/Envio por E-mail */}
      {emailModalVoucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (sendEmailMutation.isPending) return
              const trimmedEmail = overrideEmail.trim()
              const targetEmail = (
                trimmedEmail ||
                emailModalVoucher.beneficiary?.email ||
                ''
              ).trim()

              sendEmailMutation.mutate({
                voucherId: emailModalVoucher.id,
                email: targetEmail || undefined,
              })
            }}
            className="w-full max-w-md bg-card border border-border rounded-3xl p-6 shadow-2xl space-y-5 animate-in zoom-in-95"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                  <Mail size={20} />
                </div>
                <div>
                  <h3 className="font-black text-lg text-text-base">Enviar Voucher por E-mail</h3>
                  <p className="text-xs text-text-muted font-medium">
                    Código:{' '}
                    <span className="font-mono font-bold text-primary">
                      {emailModalVoucher.code}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEmailModalVoucher(null)}
                className="p-2 text-text-muted hover:text-text-base rounded-xl hover:bg-input transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-text-muted mb-1 uppercase tracking-wider">
                  Beneficiário
                </label>
                <p className="text-sm font-bold text-text-base">
                  {emailModalVoucher.beneficiary?.name ?? emailModalVoucher.beneficiaryName ?? '—'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-muted mb-1 uppercase tracking-wider">
                  E-mail alternativo (opcional)
                </label>
                <input
                  type="email"
                  value={overrideEmail}
                  onChange={(e) => setOverrideEmail(e.target.value)}
                  placeholder="Deixe em branco para usar o e-mail cadastrado"
                  className="w-full bg-input border border-border rounded-xl py-3 px-4 outline-none focus:border-primary text-sm text-text-base placeholder:text-text-muted/40"
                />
                <p className="text-[11px] text-text-muted mt-1">
                  Se informado, o ticket será enviado temporariamente para este endereço.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEmailModalVoucher(null)}
                className="px-5 py-2.5 rounded-xl border border-border text-sm font-bold text-text-muted hover:bg-input transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={sendEmailMutation.isPending}
                className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-black transition-colors flex items-center gap-2 cursor-pointer shadow-lg shadow-primary/20"
              >
                {sendEmailMutation.isPending ? 'Enviando...' : 'Confirmar Envio'}
              </button>
            </div>
          </form>
        </div>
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
