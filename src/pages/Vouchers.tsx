import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, FileText, Mail, Plus, Ticket, X } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { ListToolbar } from '../components/list/ListToolbar'
import { StatusBadge, type BadgeTone } from '../components/list/StatusBadge'
import { usePermission } from '../features/auth/hooks/use-permission'
import { listBeneficiaries } from '../features/beneficiaries/api/beneficiaries-api'
import type { Beneficiary } from '../features/beneficiaries/types/beneficiary.types'
import { BENEFICIARY_KIND_LABELS } from '../features/beneficiaries/types/beneficiary.types'
import { listBenefits } from '../features/benefits/api/benefits-api'
import { isIssuable } from '../features/benefits/is-issuable'
import { listEstablishments } from '../features/establishments/api/establishments-api'
import {
  downloadVoucherPdf,
  issueVoucher,
  listVouchers,
  sendVoucherEmail,
} from '../features/vouchers/api/vouchers-api'
import type { ListVouchersParams } from '../features/vouchers/api/vouchers-api'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { ApiError } from '../lib/api/api-error'
import { formatDate, formatDateTime } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import { useEscapeKey } from '../hooks/use-escape-key'
import { useListState } from '../hooks/use-list-state'

/**
 * Sem busca, o picker do modal "Novo Voucher" lista os N primeiros por nome.
 * 8 escondia o único beneficiário PJ de uma base com poucos casais cadastrados
 * antes dele alfabeticamente — parecia uma lista estática que nunca mudava.
 * Não resolve sozinho (uma base grande ainda corta), por isso o hint abaixo.
 */
const ISSUE_BENEFICIARY_PICKER_LIMIT = 20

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
  const queryClient = useQueryClient()
  const { isPagana, hasPermission } = usePermission()
  const canIssueVouchers = hasPermission('canIssueVouchers')
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null)

  // Estado do Modal de Envio por E-mail
  const [emailModalVoucher, setEmailModalVoucher] = useState<Voucher | null>(null)
  const [overrideEmail, setOverrideEmail] = useState('')

  // Estado do Modal de Novo Voucher (Pagana)
  const [showIssueModal, setShowIssueModal] = useState(false)
  const [issueBeneficiarySearch, setIssueBeneficiarySearch] = useState('')
  const [issueBeneficiary, setIssueBeneficiary] = useState<Beneficiary | null>(null)
  const [issueBenefitId, setIssueBenefitId] = useState('')

  useEscapeKey(() => setEmailModalVoucher(null), !!emailModalVoucher)
  useEscapeKey(() => {
    setShowIssueModal(false)
    setIssueBeneficiary(null)
  }, showIssueModal)

  const list = useListState({
    filters: [
      'status',
      'establishment',
      'beneficiaryKind',
      'period',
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
  // valor — ausência do param já significa "todos os status".
  const apiParams = useMemo(() => {
    const params = { ...list.queryParams }
    if (params.status === 'ALL') delete params.status
    return params
  }, [list.queryParams])

  const vouchersQuery = useQuery({
    queryKey: queryKeys.vouchers.list(apiParams),
    queryFn: () => listVouchers(apiParams as ListVouchersParams),
  })

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list({ limit: 200 }),
    queryFn: () => listEstablishments({ limit: 200 }),
    staleTime: 5 * 60_000,
  })

  const sendEmailMutation = useMutation({
    mutationFn: sendVoucherEmail,
    onSuccess: (_data, variables) => {
      const codeOrId = emailModalVoucher?.code || variables.voucherId.slice(0, 8)
      notify.success('E-mail enfileirado!', `O voucher ${codeOrId} foi enfileirado para envio.`)
      setEmailModalVoucher(null)
      setOverrideEmail('')
    },
    onError: (err: any) => {
      const msg =
        err?.responseBody?.code === 'BENEFICIARY_HAS_NO_EMAIL'
          ? 'O beneficiário não possui e-mail cadastrado. Informe um e-mail alternativo.'
          : err?.responseBody?.code === 'VOUCHER_NOT_RENDERABLE'
            ? 'Este voucher não está em um status que permite envio (somente ISSUED ou AVAILABLE).'
            : 'Não foi possível enviar o e-mail do voucher.'
      notify.error('Erro no envio', msg)
    },
  })

  const issueBeneficiariesQuery = useQuery({
    queryKey: queryKeys.beneficiaries.list({
      search: issueBeneficiarySearch.trim() || undefined,
      limit: ISSUE_BENEFICIARY_PICKER_LIMIT,
    }),
    queryFn: () =>
      listBeneficiaries({
        search: issueBeneficiarySearch.trim() || undefined,
        limit: ISSUE_BENEFICIARY_PICKER_LIMIT,
      }),
    enabled: showIssueModal && !issueBeneficiary,
  })

  const issueBenefitsQuery = useQuery({
    queryKey: queryKeys.benefits.list(),
    queryFn: () => listBenefits(),
    enabled: showIssueModal,
  })

  const issueVoucherMutation = useMutation({
    mutationFn: issueVoucher,
    onSuccess: async (voucher) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.vouchers.all })
      notify.success(
        'Voucher emitido com sucesso!',
        `Voucher #${voucher.code || voucher.id.slice(0, 8)} gerado para ${issueBeneficiary?.name}.`,
      )
      setShowIssueModal(false)
      setIssueBeneficiary(null)
      setIssueBenefitId('')
      setIssueBeneficiarySearch('')
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        // Mesma tradução usada em Beneficiaries.tsx: sem ela o operador recebe
        // um 422 opaco em vez de saber que o benefício não aceita este TIPO.
        if (err.code === 'BENEFIT_NOT_ELIGIBLE_FOR_KIND') {
          const alvo = issueBeneficiary
            ? BENEFICIARY_KIND_LABELS[issueBeneficiary.kind]
            : 'este tipo'
          notify.error(
            'Benefício não elegível',
            `Este benefício não pode ser emitido para beneficiário ${alvo}. ` +
              'Ajuste os tipos elegíveis do benefício ou escolha outro.',
          )
          return
        }
        notify.error(
          'Erro ao emitir voucher',
          err.message || `Erro ${err.status}: Não foi possível emitir o voucher.`,
        )
      } else {
        notify.error(
          'Erro ao emitir voucher',
          'Verifique as permissões ou se o benefício está ativo.',
        )
      }
    },
  })

  const handleOpenIssueModal = () => {
    if (!isPagana) {
      notify.error('Acesso restrito', 'Apenas usuários Pagana podem emitir vouchers diretamente.')
      return
    }
    setIssueBeneficiary(null)
    setIssueBenefitId('')
    setIssueBeneficiarySearch('')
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
                <p className="text-xs font-semibold text-text-muted">
                  {v.benefit?.name ?? v.benefitName ?? 'Benefício'}
                </p>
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
        id: 'establishment',
        header: 'Estabelecimento',
        cell: ({ row }) => (
          <span className="text-sm font-bold text-text-base">
            {row.original.establishment?.name ?? row.original.establishmentName ?? 'GAV Central'}
          </span>
        ),
      },
      {
        id: 'dates',
        header: 'Emissão',
        meta: { sortKey: 'issuedAt' },
        cell: ({ row }) => {
          const v = row.original
          const consumed = v.status === 'VALIDATED' || v.status === 'CONSUMED'
          return (
            <div className="text-xs text-text-muted font-medium">
              <p>{formatDateTime(v.issuedAt)}</p>
              {consumed ? (
                <p className="text-green-600 font-bold">
                  Utilizado: {formatDateTime(v.validatedAt)}
                </p>
              ) : (
                <p className="text-text-muted/80">Expira: {formatDate(v.expiresAt)}</p>
              )}
            </div>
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Vouchers
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Acompanhe e consulte a listagem de vouchers emitidos na GAV Resorts.
          </p>
        </div>

        {isPagana && (
          <button
            type="button"
            onClick={handleOpenIssueModal}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
          >
            <Plus size={18} /> Novo Voucher
          </button>
        )}
      </div>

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
            type: 'select',
            name: 'establishment',
            label: 'Estabelecimento',
            options: (establishmentsQuery.data?.items ?? []).map((e) => ({
              value: e.id,
              label: e.name,
            })),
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
          { type: 'month', name: 'period', label: 'Período (mês)' },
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

      {/* Modal de Novo Voucher (Pagana) */}
      {showIssueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => {
              setShowIssueModal(false)
              setIssueBeneficiary(null)
            }}
          />
          <div className="relative w-full max-w-lg rounded-3xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-primary/10 text-primary rounded-xl flex items-center justify-center">
                  <Ticket size={22} />
                </div>
                <h2 className="text-xl font-black tracking-tighter text-text-base">Novo Voucher</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowIssueModal(false)
                  setIssueBeneficiary(null)
                }}
                className="text-text-muted hover:text-text-base p-1 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5">
              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">Beneficiário</label>
                {issueBeneficiary ? (
                  <div className="flex items-center justify-between rounded-xl border border-border bg-input px-4 py-3">
                    <div>
                      <p className="text-sm font-bold text-text-base">{issueBeneficiary.name}</p>
                      <p className="text-xs font-semibold text-text-muted">
                        {BENEFICIARY_KIND_LABELS[issueBeneficiary.kind]}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIssueBeneficiary(null)}
                      className="text-xs font-bold text-primary hover:underline cursor-pointer"
                    >
                      Trocar
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={issueBeneficiarySearch}
                      onChange={(e) => setIssueBeneficiarySearch(e.target.value)}
                      placeholder="Buscar beneficiário por nome, e-mail ou telefone..."
                      className="h-12 w-full rounded-xl border border-border bg-input px-4 text-sm text-text-base outline-none focus:border-primary transition-all"
                    />
                    <div className="max-h-48 overflow-y-auto rounded-xl border border-border/60 divide-y divide-border/60">
                      {issueBeneficiariesQuery.isLoading && (
                        <p className="p-3 text-xs font-semibold text-text-muted">Buscando...</p>
                      )}
                      {issueBeneficiariesQuery.isSuccess &&
                        issueBeneficiariesQuery.data.items.length === 0 && (
                          <p className="p-3 text-xs font-semibold text-text-muted">
                            Nenhum beneficiário encontrado.
                          </p>
                        )}
                      {(issueBeneficiariesQuery.data?.items ?? []).map((beneficiary) => (
                        <button
                          key={beneficiary.id}
                          type="button"
                          onClick={() => setIssueBeneficiary(beneficiary)}
                          className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-primary/5 transition-colors cursor-pointer"
                        >
                          <span className="text-sm font-bold text-text-base">
                            {beneficiary.name}
                          </span>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                            {BENEFICIARY_KIND_LABELS[beneficiary.kind]}
                          </span>
                        </button>
                      ))}
                    </div>
                    {issueBeneficiariesQuery.isSuccess &&
                      issueBeneficiariesQuery.data.total >
                        issueBeneficiariesQuery.data.items.length && (
                        <p className="text-[11px] font-semibold text-text-muted">
                          Mostrando {issueBeneficiariesQuery.data.items.length} de{' '}
                          {issueBeneficiariesQuery.data.total}. Digite para refinar a busca.
                        </p>
                      )}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Selecione o Benefício
                </label>
                {issueBenefitsQuery.isLoading ? (
                  <p className="text-xs font-semibold text-text-muted">Carregando benefícios...</p>
                ) : (
                  <select
                    value={issueBenefitId}
                    onChange={(e) => setIssueBenefitId(e.target.value)}
                    disabled={!issueBeneficiary}
                    className="h-12 w-full rounded-xl border border-border bg-input px-4 text-sm text-text-base outline-none focus:border-primary transition-all disabled:opacity-50"
                  >
                    <option value="">Selecione um benefício...</option>
                    {(issueBenefitsQuery.data?.items ?? []).filter(isIssuable).map((benefit) => {
                      const priceStr = ((benefit.valueTierCents ?? 0) / 100).toLocaleString(
                        'pt-BR',
                        {
                          style: 'currency',
                          currency: 'BRL',
                        },
                      )
                      const label =
                        benefit.displayLabel ||
                        (benefit.establishment?.name
                          ? `${benefit.name} [${benefit.establishment.name}]`
                          : `${benefit.name} - ${priceStr}`)

                      return (
                        <option key={benefit.id} value={benefit.id}>
                          {label}
                        </option>
                      )
                    })}
                  </select>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowIssueModal(false)
                    setIssueBeneficiary(null)
                  }}
                  className="px-6 py-3 rounded-2xl border border-border font-bold text-text-muted hover:bg-border/50 transition-colors cursor-pointer text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!issueBeneficiary || !issueBenefitId || issueVoucherMutation.isPending}
                  onClick={() => {
                    if (issueBeneficiary && issueBenefitId) {
                      issueVoucherMutation.mutate({
                        beneficiaryId: issueBeneficiary.id,
                        benefitId: issueBenefitId,
                        origin: 'MANUAL_EXCEPTION',
                      })
                    }
                  }}
                  className="px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-bold transition-all shadow-lg shadow-primary/20 active:scale-95 cursor-pointer disabled:opacity-50 text-sm"
                >
                  {issueVoucherMutation.isPending ? 'Emitindo...' : 'Emitir Voucher'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
