import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, FileText, Mail, Plus, Ticket, X } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { ListToolbar } from '../components/list/ListToolbar'
import { Combobox, PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { StatusBadge, type BadgeTone } from '../components/list/StatusBadge'
import { usePermission } from '../features/auth/hooks/use-permission'
import { getBeneficiary, listBeneficiaries } from '../features/beneficiaries/api/beneficiaries-api'
import type { Beneficiary } from '../features/beneficiaries/types/beneficiary.types'
import { BENEFICIARY_KIND_LABELS } from '../features/beneficiaries/types/beneficiary.types'
import { getBenefit, listBenefits } from '../features/benefits/api/benefits-api'
import { isIssuable } from '../features/benefits/is-issuable'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import {
  ISSUE_VOUCHER_ERROR_MESSAGES,
  downloadVoucherPdf,
  issueVoucher,
  listVouchers,
  sendVoucherEmail,
} from '../features/vouchers/api/vouchers-api'
import type { ListVouchersParams } from '../features/vouchers/api/vouchers-api'
import { useIssueScope } from '../features/vouchers/hooks/use-issue-scope'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { ApiError } from '../lib/api/api-error'
import { formatDate } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import { useEscapeKey } from '../hooks/use-escape-key'
import { useListState } from '../hooks/use-list-state'

/** Tamanho de página do picker de beneficiário/benefício do modal "Novo Voucher". */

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
  const { user, isPagana, hasPermission } = usePermission()
  const canIssueVouchers = hasPermission('canIssueVouchers')
  // Emissão direta pela web: Pagana, ou conta CENTRAL com a permissão. Uma
  // conta de parceiro também carrega `canIssueVouchers` (D11), mas o fluxo
  // dela é outro — o botão continua escondido para quem tem estabelecimento.
  const canIssueDirectly = isPagana || (canIssueVouchers && !user?.establishmentId)
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null)

  // Estado do Modal de Envio por E-mail
  const [emailModalVoucher, setEmailModalVoucher] = useState<Voucher | null>(null)
  const [overrideEmail, setOverrideEmail] = useState('')

  // Estado do Modal de Novo Voucher (Pagana)
  const [showIssueModal, setShowIssueModal] = useState(false)
  const [issueBeneficiary, setIssueBeneficiary] = useState<Beneficiary | null>(null)
  const [issueBenefitId, setIssueBenefitId] = useState('')
  const issueScope = useIssueScope({
    beneficiary: issueBeneficiary,
    memberships: user?.memberships,
    isPagana,
    enabled: showIssueModal,
  })

  const closeIssueModal = () => {
    setShowIssueModal(false)
    setIssueBeneficiary(null)
    setIssueBenefitId('')
    issueScope.reset()
  }

  useEscapeKey(() => setEmailModalVoucher(null), !!emailModalVoucher)
  useEscapeKey(closeIssueModal, showIssueModal)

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

  const issueVoucherMutation = useMutation({
    mutationFn: issueVoucher,
    onSuccess: async (voucher) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.vouchers.all })
      notify.success(
        'Voucher emitido com sucesso!',
        `Voucher #${voucher.code || voucher.id.slice(0, 8)} gerado para ${issueBeneficiary?.name}.`,
      )
      closeIssueModal()
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        // Só aparecem se o vínculo mudou entre o /auth/me e o envio (ou se a
        // consulta de salas falhou): o formulário já pergunta o que a API exige.
        const scoped = err.code ? ISSUE_VOUCHER_ERROR_MESSAGES[err.code] : undefined
        if (scoped) {
          notify.error(scoped.title, scoped.message)
          return
        }
        // Mesma tradução usada em Beneficiaries.tsx: sem ela o operador recebe
        // um 422 opaco em vez de saber que o benefício não aceita este TIPO.
        if (err.code === 'BENEFIT_NOT_ELIGIBLE_FOR_KIND') {
          const alvo = issueBeneficiary
            ? BENEFICIARY_KIND_LABELS[issueBeneficiary.kind]
            : 'este tipo'
          notify.error(
            'Benefício não elegível',
            `Este benefício não pode ser emitido para beneficiário ${alvo}. ` +
              'Escolha um benefício que atenda a este tipo de beneficiário.',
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
    if (!canIssueDirectly) {
      notify.error('Acesso restrito', 'Sua conta não pode emitir vouchers diretamente.')
      return
    }
    setIssueBeneficiary(null)
    setIssueBenefitId('')
    issueScope.reset()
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Vouchers
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Acompanhe e consulte a listagem de vouchers emitidos na GAV Resorts.
          </p>
        </div>

        {canIssueDirectly && (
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
            onClick={closeIssueModal}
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
                onClick={closeIssueModal}
                className="text-text-muted hover:text-text-base p-1 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5">
              <div>
                <label
                  htmlFor="issue-beneficiary"
                  className="mb-2 block text-sm font-bold text-text-base"
                >
                  Beneficiário
                </label>
                <Combobox<Beneficiary>
                  id="issue-beneficiary"
                  namespace="issue-beneficiary"
                  value={issueBeneficiary?.id ?? null}
                  onChange={(value) => {
                    if (!value) setIssueBeneficiary(null)
                  }}
                  onSelectItem={setIssueBeneficiary}
                  fetchOptions={(search) =>
                    listBeneficiaries({
                      search: search || undefined,
                      // Só a Pagana emite voucher de casal pela web: conta
                      // central não-Pagana nem vê casais na busca.
                      kind: isPagana ? undefined : 'COMPANY',
                      limit: PICKER_PAGE_SIZE,
                    })
                  }
                  fetchById={getBeneficiary}
                  getId={(b) => b.id}
                  getLabel={(b) => b.name}
                  getHint={(b) => BENEFICIARY_KIND_LABELS[b.kind]}
                  placeholder="Buscar beneficiário por nome, e-mail ou telefone..."
                  emptyMessage="Nenhum beneficiário encontrado."
                />
              </div>

              {issueScope.coupleBlocked && (
                <p
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-700"
                >
                  Só a Pagana emite voucher de casal pela web. Escolha um beneficiário PJ.
                </p>
              )}

              {issueBeneficiary && !issueScope.coupleBlocked && issueScope.isLoadingCompanies && (
                <p className="text-xs font-semibold text-text-muted">Carregando empresas...</p>
              )}

              {issueBeneficiary && !issueScope.coupleBlocked && issueScope.companiesError && (
                <p role="alert" className="text-xs font-semibold text-red-600">
                  Não foi possível carregar as empresas. Tente de novo.
                </p>
              )}

              {issueBeneficiary &&
                !issueScope.coupleBlocked &&
                issueScope.needsCompany &&
                !issueScope.companiesError && (
                  <div>
                    <label
                      htmlFor="issue-company"
                      className="mb-2 block text-sm font-bold text-text-base"
                    >
                      {issueScope.source === 'catalog' ? 'Empresa' : 'Empresa emissora'}
                    </label>
                    <Combobox
                      id="issue-company"
                      value={issueScope.issuerCompanyId}
                      onChange={issueScope.setIssuerCompanyId}
                      options={issueScope.companyOptions}
                      clearable={false}
                      placeholder="Escolha a empresa que emite este voucher..."
                    />
                    <p className="mt-1 text-[11px] text-text-muted">
                      {issueScope.source === 'catalog'
                        ? 'Sua conta não tem vínculo; escolha no catálogo a empresa a carimbar no voucher.'
                        : 'Seu vínculo cobre mais de uma empresa; a escolhida fica carimbada no voucher.'}
                    </p>
                  </div>
                )}

              {issueBeneficiary?.kind === 'COUPLE' && issueScope.isLoadingUnits && (
                <p className="text-xs font-semibold text-text-muted">
                  Carregando salas de vendas...
                </p>
              )}

              {issueBeneficiary?.kind === 'COUPLE' && issueScope.unitsError && (
                <p role="alert" className="text-xs font-semibold text-red-600">
                  Não foi possível carregar as salas de vendas desta empresa. Tente de novo.
                </p>
              )}

              {issueBeneficiary?.kind === 'COUPLE' && issueScope.noActiveUnits && (
                <p role="alert" className="text-xs font-semibold text-red-600">
                  Esta empresa não tem sala de vendas ativa; escolha outra empresa.
                </p>
              )}

              {issueBeneficiary?.kind === 'COUPLE' && issueScope.needsUnit && (
                <div>
                  <label
                    htmlFor="issue-unit"
                    className="mb-2 block text-sm font-bold text-text-base"
                  >
                    Sala de vendas
                  </label>
                  <Combobox
                    id="issue-unit"
                    value={issueScope.salesUnitId}
                    onChange={issueScope.setSalesUnitId}
                    options={issueScope.unitOptions}
                    clearable={false}
                    placeholder="Escolha a sala que emite este voucher de casal..."
                  />
                  <p className="mt-1 text-[11px] text-text-muted">
                    {issueScope.source === 'catalog'
                      ? 'Voucher de casal leva a sala de vendas da empresa escolhida.'
                      : 'Voucher de casal leva a sala de vendas; seu vínculo cobre mais de uma.'}
                  </p>
                </div>
              )}

              <div>
                <label
                  htmlFor="issue-benefit"
                  className="mb-2 block text-sm font-bold text-text-base"
                >
                  Selecione o Benefício
                </label>
                <Combobox
                  id="issue-benefit"
                  namespace="issue-benefit"
                  value={issueBenefitId || null}
                  onChange={(value) => setIssueBenefitId(value ?? '')}
                  disabled={!issueBeneficiary}
                  fetchOptions={async (search) => {
                    const res = await listBenefits({
                      search: search || undefined,
                      limit: PICKER_PAGE_SIZE,
                    })
                    const items = res.items.filter(isIssuable)
                    return { ...res, items, total: items.length }
                  }}
                  fetchById={getBenefit}
                  getId={(benefit) => benefit.id}
                  getLabel={(benefit) => {
                    const priceStr = ((benefit.valueTierCents ?? 0) / 100).toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })
                    return (
                      benefit.displayLabel ||
                      (benefit.establishment?.name
                        ? `${benefit.name} [${benefit.establishment.name}]`
                        : `${benefit.name} - ${priceStr}`)
                    )
                  }}
                  placeholder="Buscar benefício..."
                  emptyMessage="Nenhum benefício encontrado."
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeIssueModal}
                  className="px-6 py-3 rounded-2xl border border-border font-bold text-text-muted hover:bg-border/50 transition-colors cursor-pointer text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    !issueBeneficiary ||
                    !issueBenefitId ||
                    !issueScope.isReady ||
                    issueVoucherMutation.isPending
                  }
                  onClick={() => {
                    if (issueBeneficiary && issueBenefitId && issueScope.isReady) {
                      issueVoucherMutation.mutate({
                        beneficiaryId: issueBeneficiary.id,
                        benefitId: issueBenefitId,
                        origin: 'MANUAL_EXCEPTION',
                        ...issueScope.payload,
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
