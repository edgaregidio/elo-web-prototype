import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  AlertCircle,
  Ban,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck,
  FileText,
  FileUp,
  Gift,
  MapPin,
  MoreVertical,
  Pencil,
  Play,
  Tag,
  X,
} from 'lucide-react'
import { Can } from '../features/auth/components/Can'
import { usePermission } from '../features/auth/hooks/use-permission'
import { PARTNERS_LIST } from '../components/@core/nav-items'
import { accountPath } from '../features/account/account'
import { getEstablishment } from '../features/establishments/api/establishments-api'
import {
  deactivateEstablishment,
  updateEstablishment,
} from '../features/establishments/api/establishments-api'
import type { UpdateEstablishmentInput } from '../features/establishments/types/establishment.types'
import { queryKeys } from '../lib/query/query-keys'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'
import { PageHeader } from '../components/@core/PageHeader'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { describeStatementTransitionError } from '../features/statements/transition-statement-error'
import { InfoRow } from '../components/detail/InfoRow'
import { MiniMetric } from '../components/detail/MiniMetric'
import { PaginationControl } from '../components/common/PaginationControl'
import { StatusBadge } from '../components/list/StatusBadge'
import { useEscapeKey } from '../hooks/use-escape-key'
import { useListState } from '../hooks/use-list-state'

import {
  getStatementDetail,
  listStatements,
  transitionStatement,
  transitionStatementsBatch,
} from '../features/statements/api/statements-api'
import {
  describeBatchItemFailure,
  describeBatchRequestRefusal,
} from '../features/statements/batch-transition-error'
import {
  BatchConfirmDialog,
  type ApprovalCandidate,
} from '../features/statements/components/BatchConfirmDialog'
// import { presignUpload, uploadFileToPresignedUrl } from '../features/uploads/api/uploads-api'
import type {
  BilledTo,
  StatementAttachment,
  StatementStatus,
  StatementTransitionAction,
} from '../features/statements/types/statement.types'

const months = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

type MonthlyStatement = {
  id: string
  month: string
  consumedGifts: number
  invoiceAmount: number
  invoiceCode: string
  status: StatementStatus
  attachment?: StatementAttachment | null
  rejectionReason?: string | null
  /** Em centavos — o modal de aprovação soma e formata em cima disto, não de `invoiceAmount`. */
  totalDueCents: number
  /** A empresa faturada (PP-66). Bloqueia a aprovação quando ausente. */
  billedTo?: BilledTo | null
  /** Espelha `attachment?.present` — é o que `approvalBlockersFor` lê. */
  hasAttachment?: boolean
}

export function PartnerDetails() {
  const { canViewMonetaryTotals, can } = usePermission()
  const { partnerId = '' } = useParams<{ partnerId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // A lista de parceiros exige canManageMasterData (PP-101); contas sem a
  // permissão (ex.: Financeiro, parceiro) voltam para o Início em vez de
  // um /parceiros que a rota vai redirecionar de qualquer forma.
  const canOpenPartnersList = can(PARTNERS_LIST)
  // Sem `?empresa` (PP-101, revisão #88, achado 7 do round 2):
  // `WorkContextProvider` restaura a empresa validada da sessão numa
  // navegação sem o parâmetro, como já faz para os breadcrumbs abaixo —
  // repassar a query crua daqui contraria o contrato de `contextHref`.
  const partnersListDestination = canOpenPartnersList ? '/parceiros' : '/'
  const [isEditing, setIsEditing] = useState(false)
  const [showStatusModal, setShowStatusModal] = useState(false)
  const [establishmentDraft, setEstablishmentDraft] = useState<UpdateEstablishmentInput>({})
  const establishmentQuery = useQuery({
    queryKey: queryKeys.establishments.detail(partnerId),
    queryFn: () => getEstablishment(partnerId),
    enabled: Boolean(partnerId),
  })
  const [invoiceToConfirm, setInvoiceToConfirm] = useState<MonthlyStatement | null>(null)

  const updateMutation = useMutation({
    mutationFn: (input: UpdateEstablishmentInput) => updateEstablishment(partnerId, input),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.establishments.detail(partnerId), updated)
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.list() })
      setEstablishmentDraft({})
      setIsEditing(false)
      notify.success('Parceiro atualizado')
    },
    onError: (err) =>
      notify.error(
        'Falha ao atualizar parceiro',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: {
            400: 'Revise os dados: o servidor recusou o corpo da alteração.',
            403: 'Seu usuário não tem permissão para editar parceiros.',
            404: 'Este parceiro não existe mais.',
          },
          fallback: 'Não foi possível atualizar o parceiro. Tente novamente em instantes.',
        }),
      ),
  })

  const statusMutation = useMutation({
    mutationFn: (isCurrentlyActive: boolean) =>
      isCurrentlyActive
        ? deactivateEstablishment(partnerId)
        : updateEstablishment(partnerId, { active: true }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.all })
      notify.success(updated.active ? 'Parceiro ativado' : 'Parceiro desativado')
      navigate(partnersListDestination, { replace: true })
    },
    onError: (err) =>
      notify.error(
        'Falha ao alterar status do parceiro',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            TSE_OWNED_RESOURCE_READ_ONLY:
              'Este parceiro é espelhado do TSE: ative ou desative o cadastro no TSE.',
          },
          byStatus: {
            403: 'Seu usuário não tem permissão para alterar o status de parceiros.',
            404: 'Este parceiro não existe mais.',
          },
          fallback: 'Não foi possível alterar o status do parceiro.',
        }),
      ),
  })

  // Pagina de verdade em vez de aceitar os 50 do padrao do servidor e
  // descartar o `total` que ele ja mandava.
  const statementsList = useListState({ filters: [], defaultSort: '-period', persist: false })

  const statementsQuery = useQuery({
    queryKey: queryKeys.statements.list({
      establishment: partnerId,
      ...statementsList.queryParams,
    }),
    queryFn: () =>
      listStatements({
        establishment: partnerId,
        limit: statementsList.limit,
        offset: (statementsList.page - 1) * statementsList.limit,
      }),
    enabled: Boolean(partnerId),
  })

  const [statementToApprove, setStatementToApprove] = useState<MonthlyStatement | null>(null)
  const [statementToReject, setStatementToReject] = useState<MonthlyStatement | null>(null)
  const [statementToAttach, setStatementToAttach] = useState<MonthlyStatement | null>(null)
  const [activeStatementDetail, setActiveStatementDetail] = useState<MonthlyStatement | null>(null)
  const [popoverOpenId, setPopoverOpenId] = useState<string | null>(null)
  const [rejectionReasonInput, setRejectionReasonInput] = useState('')
  // A recusa da requisição de aprovação (senha ausente/errada/bloqueada):
  // mantém o modal aberto, ao contrário das outras recusas de transição.
  const [approveRefusal, setApproveRefusal] = useState<string | null>(null)

  useEscapeKey(() => setShowStatusModal(false), showStatusModal)
  useEscapeKey(() => setInvoiceToConfirm(null), !!invoiceToConfirm)
  // Sem binding de Escape aqui: `BatchConfirmDialog` já tem o próprio, e
  // chama `onCancel` (abaixo) — dois listeners fechando o mesmo modal
  // divergiriam no dia em que um dos dois ganhasse um efeito colateral extra.
  useEscapeKey(() => setStatementToReject(null), !!statementToReject)
  useEscapeKey(() => setStatementToAttach(null), !!statementToAttach)
  useEscapeKey(() => setActiveStatementDetail(null), !!activeStatementDetail)

  useEffect(() => {
    if (!popoverOpenId) return
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (!target.closest('[data-popover-menu]') && !target.closest('[data-popover-trigger]')) {
        setPopoverOpenId(null)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [popoverOpenId])

  const closeTransitionModals = () => {
    setInvoiceToConfirm(null)
    setStatementToApprove(null)
    setStatementToReject(null)
    setRejectionReasonInput('')
  }

  const transitionMutation = useMutation({
    mutationFn: ({
      id,
      action,
      reason,
    }: {
      id: string
      action: StatementTransitionAction
      reason?: string
    }) => transitionStatement(id, { action, reason }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
      closeTransitionModals()

      const labels: Record<StatementTransitionAction, string> = {
        SUBMIT: 'Fatura submetida para análise',
        START_REVIEW: 'Análise iniciada',
        APPROVE: 'Fatura aprovada',
        REJECT: 'Fatura devolvida/rejeitada',
        MARK_PAID: 'Fatura marcada como paga',
      }
      notify.success(labels[variables.action] ?? 'Status da fatura atualizado')
    },
    onError: async (err, variables) => {
      // `err.message` aqui era a frase interna do client ("A API respondeu
      // com status 409"); os códigos desta rota dizem qual movimento foi
      // recusado e por quê — ver `describeStatementTransitionError`.
      const { title, description } = describeStatementTransitionError(err)
      notify.error(title, description)
      // Transição ilegal (409) ou fatura sumida (404): a linha na tela está
      // velha (ex.: já paga em outra aba). Recarrega e fecha os modais DESTA
      // fatura, para o status voltar a ser o da API em vez de seguir
      // oferecendo uma ação que o servidor recusa. Nos demais erros o modal
      // fica aberto.
      const isStaleRow =
        err instanceof ApiError &&
        (err.code === 'STATEMENT_ILLEGAL_TRANSITION' || err.status === 404)
      if (!isStaleRow) return
      await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
      const closeIfSame = (current: MonthlyStatement | null) =>
        current?.id === variables.id ? null : current
      setInvoiceToConfirm(closeIfSame)
      setStatementToApprove(closeIfSame)
      setActiveStatementDetail(closeIfSame)
      setStatementToReject(closeIfSame)
      // REJECT só sai do modal de rejeição: o motivo digitado era desta fatura.
      if (variables.action === 'REJECT') setRejectionReasonInput('')
    },
  })

  const approveMutation = useMutation({
    mutationFn: transitionStatementsBatch,
    // O erro é tratado no próprio `catch` de quem chama `mutateAsync` (recusa
    // inline no modal, ou toast próprio). Sem a flag, o default do
    // `MutationCache` mostraria um segundo toast por cima.
    meta: { skipGlobalErrorToast: true },
  })

  /** O recorte de `MonthlyStatement` que `BatchConfirmDialog` precisa. */
  const toApprovalCandidate = (s: MonthlyStatement): ApprovalCandidate => ({
    id: s.id,
    establishmentName: establishmentQuery.data?.name ?? s.id,
    totalDueCents: s.totalDueCents,
    billedTo: s.billedTo,
    hasAttachment: s.hasAttachment,
  })

  /**
   * A aprovação unitária passa pela MESMA rota de lote do fechamento mensal
   * (`POST /statements/transitions`, PP-70), com um id só — é o que garante
   * que esta tela e a tela de fechamento em lote nunca divergem na exigência
   * de senha e checklist para aprovar.
   */
  const runApprove = async (extra: { password?: string }) => {
    if (!statementToApprove) return
    setApproveRefusal(null)
    const approvedId = statementToApprove.id
    try {
      const result = await approveMutation.mutateAsync({
        statementIds: [approvedId],
        action: 'APPROVE',
        password: extra.password,
      })
      const [item] = result.items
      // Fecha o modal ANTES de aguardar a invalidação: com o botão já
      // reabilitado por `isPending` virar `false`, esperar o refetch inteiro
      // deixava uma janela em que o operador clicava "Aprovar" de novo.
      setStatementToApprove(null)
      if (item?.outcome === 'REFUSED') {
        notify.error('Fatura não aprovada', describeBatchItemFailure(item))
        // Transição ilegal (409) ou fatura sumida (404): a linha ficou velha
        // (outra aba já mudou o status). Fecha também o detalhe desta mesma
        // fatura, igual ao `onError` do `transitionMutation` antigo.
        if (item.code === 'STATEMENT_ILLEGAL_TRANSITION' || item.status === 404) {
          const closeIfSame = (current: MonthlyStatement | null) =>
            current?.id === approvedId ? null : current
          setActiveStatementDetail(closeIfSame)
          setInvoiceToConfirm(closeIfSame)
        }
      } else {
        notify.success('Fatura aprovada')
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
    } catch (err) {
      const described = describeBatchRequestRefusal(err, 'APPROVE')
      // A recusa da senha mantém o modal ABERTO e a seleção intacta — fechá-lo
      // obrigaria a refazer a conferência inteira por um erro de digitação.
      if (described.password) {
        setApproveRefusal(described.description)
      } else {
        setStatementToApprove(null)
        notify.error(described.title, described.description)
      }
    }
  }

  // const [selectedFile, setSelectedFile] = useState<File | null>(null)
  // const [isUploading, setIsUploading] = useState(false)

  // const attachMutation = useMutation({
  //   mutationFn: ({ id, key }: { id: string; key: string }) => attachStatementDocument(id, { key }),
  //   onSuccess: async () => {
  //     await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
  //     setStatementToAttach(null)
  //     setSelectedFile(null)
  //     notify.success('Nota Fiscal enviada e anexada com sucesso!')
  //   },
  //   onError: (err) => {
  //     if (err instanceof ApiError) {
  //       notify.error('Erro ao vincular Nota Fiscal', err.message)
  //     } else {
  //       notify.error('Não foi possível vincular o documento.')
  //     }
  //   },
  // })

  // const handleUploadAndAttach = async () => {
  //   if (!statementToAttach || !selectedFile) return
  //
  //   setIsUploading(true)
  //   try {
  //     // 1. Solicita a URL pré-assinada e a chave do bucket ao backend
  //     const presign = await presignUpload({
  //       kind: 'STATEMENT_ATTACHMENT',
  //       contentType: selectedFile.type || 'application/pdf',
  //       sizeBytes: selectedFile.size,
  //     })
  //
  //     // 2. Faz o upload direto via PUT HTTP para a URL pré-assinada
  //     await uploadFileToPresignedUrl(presign.url, selectedFile)
  //
  //     // 3. Registra a chave gerada na fatura do parceiro
  //     await attachMutation.mutateAsync({
  //       id: statementToAttach.id,
  //       key: presign.key,
  //     })
  //
  //     // 4. Submete a fatura automaticamente para a GAV (transição de PENDING_ATTACHMENT/REJECTED para SUBMITTED)
  //     await transitionMutation.mutateAsync({
  //       id: statementToAttach.id,
  //       action: 'SUBMIT',
  //     })
  //   } catch (err) {
  //     if (err instanceof ApiError) {
  //       notify.error('Erro no upload ou envio', err.message)
  //     } else if (err instanceof Error) {
  //       notify.error('Erro no upload ou envio', err.message)
  //     } else {
  //       notify.error('Erro ao enviar arquivo da Nota Fiscal')
  //     }
  //   } finally {
  //     setIsUploading(false)
  //   }
  // }

  const monthlyStatements = useMemo<MonthlyStatement[]>(() => {
    if (!statementsQuery.data) return []

    return statementsQuery.data.items.map((stmt) => {
      const [, monthNum] = stmt.period.split('-')
      const monthIndex = parseInt(monthNum, 10) - 1
      const monthName = months[monthIndex] ?? stmt.period

      return {
        id: stmt.id,
        month: monthName,
        consumedGifts: stmt.consumedCount,
        invoiceAmount: stmt.totalDueCents / 100,
        invoiceCode: `FAT-${stmt.period}`,
        status: stmt.status,
        attachment: stmt.attachment,
        rejectionReason: stmt.reason ?? stmt.rejectionReason,
        totalDueCents: stmt.totalDueCents,
        billedTo: stmt.billedTo,
        hasAttachment: stmt.hasAttachment ?? stmt.attachment?.present,
      }
    })
  }, [statementsQuery.data])

  // Sem canManageMasterData o crumb fica só texto, mesmo padrão do
  // "Vouchers" em Verification.tsx (PP-98). `PageHeader` nunca transforma o
  // último item em link (é sempre a página atual): sem este item final,
  // "Parceiros" perderia o `to` nas trilhas de carregamento/erro abaixo,
  // embora a página já esteja em `/parceiros/:id`.
  const partnerDetailsBreadcrumb = [
    { label: 'Início', to: '/' },
    { label: 'Parceiros', to: canOpenPartnersList ? '/parceiros' : undefined },
    { label: 'Parceiro' },
  ]

  if (establishmentQuery.isPending) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader breadcrumb={partnerDetailsBreadcrumb} title="Parceiro" />
        <p className="p-10 text-center font-bold text-text-muted">Carregando parceiro...</p>
      </div>
    )
  }

  if (establishmentQuery.error instanceof ApiError && establishmentQuery.error.status === 404) {
    return <Navigate to={partnersListDestination} replace />
  }

  if (establishmentQuery.isError || !establishmentQuery.data) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader breadcrumb={partnerDetailsBreadcrumb} title="Parceiro" />
        <div className="p-10 text-center">
          <p className="font-bold text-red-500">Não foi possível carregar o parceiro.</p>
          <button
            onClick={() => void establishmentQuery.refetch()}
            className="mt-3 font-black text-primary"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    )
  }

  // A página mostra só o que a API de establishments devolve: e-mail,
  // telefone, site e gestor não têm fonte real ainda (contatos chegam com
  // PP-103) e por isso não aparecem.
  const establishment = establishmentQuery.data
  const normalizedDraft = {
    invoicePaymentTermDays:
      establishmentDraft.invoicePaymentTermDays !== undefined
        ? establishmentDraft.invoicePaymentTermDays
        : establishment.invoicePaymentTermDays,
  }
  const hasEstablishmentChanges =
    normalizedDraft.invoicePaymentTermDays !== establishment.invoicePaymentTermDays
  // Em branco continua válido (`null`, "sem prazo acordado"); o `type="button"`
  // do Salvar não passa pelo HTML5 min/max/step, então quem barra fora da
  // faixa 0..365 é este check, não o navegador.
  const invoicePaymentTermDaysValue = normalizedDraft.invoicePaymentTermDays
  const invoicePaymentTermDaysError =
    invoicePaymentTermDaysValue != null &&
    (!Number.isInteger(invoicePaymentTermDaysValue) ||
      invoicePaymentTermDaysValue < 0 ||
      invoicePaymentTermDaysValue > 365)
      ? 'Informe um número inteiro entre 0 e 365, ou deixe em branco para "sem prazo".'
      : null

  const saveEstablishment = () => {
    updateMutation.mutate({
      invoicePaymentTermDays: normalizedDraft.invoicePaymentTermDays,
    })
  }

  const totalUsed = monthlyStatements.reduce((acc, item) => acc + item.consumedGifts, 0)
  const totalRevenue = monthlyStatements.reduce((acc, item) => acc + item.invoiceAmount, 0)
  // O "pago" é sempre o status da API (PATCH /statements/{id} MARK_PAID):
  // nada de marcar só no estado local, senão recarregar a página desfaz.
  const handleConfirmPayment = () => {
    if (!invoiceToConfirm) return
    transitionMutation.mutate({ id: invoiceToConfirm.id, action: 'MARK_PAID' })
  }

  const stats = [
    {
      label: 'Brindes utilizados',
      value: totalUsed.toLocaleString('pt-BR'),
      icon: <CheckCircle2 size={20} />,
      color: 'bg-primary',
    },
    ...(canViewMonetaryTotals
      ? [
          {
            label: 'Valor total',
            value: totalRevenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
            icon: <Gift size={20} />,
            color: 'bg-primary',
          },
        ]
      : []),
  ]

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <header className="flex flex-col gap-6">
        <div className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[36px] p-5 md:p-8 shadow-sm overflow-hidden relative">
          <div className="absolute -right-20 -top-24 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4 md:gap-5 min-w-0">
              <div className="w-16 h-16 md:w-20 md:h-20 aspect-square shrink-0 bg-primary rounded-[24px] flex items-center justify-center text-white shadow-xl">
                <Building2 className="w-8 h-8 md:w-10 md:h-10" />
              </div>

              <div className="min-w-0 text-left flex-1">
                <PageHeader
                  breadcrumb={[
                    { label: 'Início', to: '/' },
                    { label: 'Parceiros', to: canOpenPartnersList ? '/parceiros' : undefined },
                    { label: establishment.name },
                  ]}
                  title={establishment.name}
                  subtitle="Este painel consolida os brindes consumidos no estabelecimento e as faturas mensais que a GAV Resorts precisa repassar ao parceiro."
                  badges={
                    <span
                      className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest ${
                        establishment.active
                          ? 'bg-green-500/10 text-green-500'
                          : 'bg-red-500/10 text-red-500'
                      }`}
                    >
                      {establishment.active ? 'Ativo' : 'Inativo'}
                    </span>
                  }
                />
              </div>
            </div>

            {/* Só quem revisa extratos — a rota da conta exige a mesma flag, e um
                link para uma tela que redireciona é um beco sem saída. */}
            <Can perform="canReviewStatements">
              <Link
                to={accountPath(partnerId)}
                state={{ backTo: `/parceiros/${partnerId}`, backLabel: 'Voltar para o parceiro' }}
                data-slot="partner-account-link"
                className="inline-flex w-fit items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm font-black text-primary hover:border-primary transition-colors"
              >
                Ver conta do parceiro
              </Link>
            </Can>
          </div>
        </div>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-6">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="bg-card/40 backdrop-blur-xl p-5 md:p-6 rounded-[28px] border border-border shadow-sm hover:border-primary/40 transition-all"
          >
            <div
              className={`w-11 h-11 ${stat.color} rounded-2xl flex items-center justify-center text-white shadow-lg mb-5`}
            >
              {stat.icon}
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
              {stat.label}
            </p>
            <h3 className="text-2xl md:text-3xl font-black tracking-tighter text-text-base mt-2">
              {stat.value}
            </h3>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-1 flex flex-col gap-6">
          <div className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[32px] p-5 md:p-6 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className="text-lg font-black tracking-tighter text-text-base">
                    Detalhes do empreendimento
                  </h2>
                  <StatusBadge tone="slate" label="Sincronizado do TSE" />
                </div>
                <p className="text-xs text-text-muted font-medium mt-1">
                  Informações cadastrais do parceiro.
                </p>
              </div>
              {!isEditing && (
                <Can perform="canManageMasterData" requirePagana>
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-black text-primary hover:border-primary"
                  >
                    <Pencil size={14} /> Editar
                  </button>
                </Can>
              )}
            </div>

            <div className="mt-6 space-y-3">
              {isEditing ? (
                <>
                  {/* CNPJ, Segmento e Localização são do TSE: mostrados como
                      contexto, nunca como input -- só "Prazo da fatura" é
                      editável por aqui. Sem isto, quem estivesse editando
                      perderia de vista qual parceiro tem nas mãos.
                      Reativação:
                      docs/tech-debt/2026-09-03-escrita-local-de-master-data-desligada.md */}
                  <InfoRow
                    icon={<Building2 size={16} />}
                    label="CNPJ"
                    value={establishment.document}
                  />
                  <InfoRow
                    icon={<Tag size={16} />}
                    label="Segmento"
                    value={establishment.segment}
                  />
                  <InfoRow
                    icon={<MapPin size={16} />}
                    label="Localização"
                    value={`${establishment.city}, Brasil`}
                  />
                  <p className="text-xs text-text-muted">
                    CNPJ, segmento e localização vêm do TSE e só são editáveis por lá.
                  </p>

                  <label className="block">
                    <span className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                      Prazo da fatura
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      step={1}
                      inputMode="numeric"
                      aria-invalid={invoicePaymentTermDaysError !== null}
                      value={normalizedDraft.invoicePaymentTermDays ?? ''}
                      onChange={(event) => {
                        const raw = event.target.value
                        setEstablishmentDraft({
                          invoicePaymentTermDays: raw === '' ? null : Number(raw),
                        })
                      }}
                      placeholder="Ex: 30"
                      className="mt-2 w-full rounded-xl border border-border bg-page px-4 py-3 text-sm font-bold text-text-base outline-none focus:border-primary"
                    />
                    {invoicePaymentTermDaysError && (
                      <p className="mt-1.5 text-xs font-bold text-red-500">
                        {invoicePaymentTermDaysError}
                      </p>
                    )}
                  </label>
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEstablishmentDraft({})
                        setIsEditing(false)
                      }}
                      className="flex-1 rounded-xl border border-border px-3 py-2 text-xs font-black text-text-base"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={saveEstablishment}
                      disabled={
                        updateMutation.isPending ||
                        !hasEstablishmentChanges ||
                        invoicePaymentTermDaysError !== null
                      }
                      className="flex-1 rounded-xl bg-primary px-3 py-2 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {updateMutation.isPending ? 'Salvando...' : 'Salvar'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <InfoRow
                    icon={<Building2 size={16} />}
                    label="CNPJ"
                    value={establishment.document}
                  />
                  <InfoRow
                    icon={<Tag size={16} />}
                    label="Segmento"
                    value={establishment.segment}
                  />
                  <InfoRow
                    icon={<MapPin size={16} />}
                    label="Localização"
                    value={`${establishment.city}, Brasil`}
                  />
                  <InfoRow
                    icon={<CalendarDays size={16} />}
                    label="Prazo da fatura"
                    value={
                      establishment.invoicePaymentTermDays == null
                        ? 'Não definido'
                        : `${establishment.invoicePaymentTermDays} dias`
                    }
                  />
                  <Can perform="canManageMasterData" capability="establishmentWrites" requirePagana>
                    <button
                      type="button"
                      onClick={() => setShowStatusModal(true)}
                      className={`w-full rounded-xl border px-4 py-3 text-xs font-black uppercase ${establishment.active ? 'border-red-500/30 text-red-500 hover:bg-red-500/5' : 'border-green-500/30 text-green-500 hover:bg-green-500/5'}`}
                    >
                      {establishment.active ? 'Desativar' : 'Ativar'} empreendimento
                    </button>
                  </Can>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="xl:col-span-2 rounded-[28px] md:rounded-[32px] border border-border bg-card/40 backdrop-blur-xl shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-5 md:p-6 border-b border-border">
            <div>
              <h2 className="text-lg font-black tracking-tighter text-text-base">Extrato mensal</h2>
              <p className="text-xs text-text-muted font-medium mt-1">
                Faturas fechadas para repasse aos parceiros, conforme brindes consumidos no
                estabelecimento.
              </p>
            </div>
          </div>

          <div className="md:hidden divide-y divide-border/60">
            {monthlyStatements.length === 0 ? (
              <div className="p-8 text-center text-sm font-semibold text-text-muted">
                Nenhum extrato encontrado para este estabelecimento.
              </div>
            ) : (
              monthlyStatements.map((statement) => {
                const isPaid = statement.status === 'PAID'
                const isPopoverOpen = popoverOpenId === statement.invoiceCode

                return (
                  <div key={statement.invoiceCode} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-black text-text-base">{statement.month}</h3>
                        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mt-1">
                          {statement.invoiceCode}
                        </p>
                      </div>
                      <InvoiceStatus status={statement.status} />
                    </div>

                    <div className="mt-4">
                      <MiniMetric
                        label="Brindes consumidos no mês"
                        value={statement.consumedGifts.toLocaleString('pt-BR')}
                      />
                    </div>

                    {canViewMonetaryTotals && (
                      <div className="rounded-2xl bg-page/50 border border-border/50 p-4 mt-3">
                        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                          Valor da fatura
                        </p>
                        <p className="text-xl font-black text-primary mt-1">
                          {statement.invoiceAmount.toLocaleString('pt-BR', {
                            style: 'currency',
                            currency: 'BRL',
                          })}
                        </p>
                      </div>
                    )}

                    {statement.rejectionReason && (
                      <div className="mt-3 rounded-2xl bg-red-500/10 border border-red-500/20 p-3.5">
                        <p className="text-[10px] font-black uppercase text-red-500 flex items-center gap-1.5">
                          <Ban size={14} /> Motivo da Rejeição:
                        </p>
                        <p className="text-xs font-semibold text-red-600 dark:text-red-400 mt-1">
                          {statement.rejectionReason}
                        </p>
                      </div>
                    )}

                    <div className="flex items-center gap-2 mt-4 relative">
                      {/* Ação Principal Direta por Status */}
                      {/* {(statement.status === 'PENDING_ATTACHMENT' ||
                        statement.status === 'REJECTED' ||
                        !statement.status) && (
                        <button
                          type="button"
                          onClick={() => {
                            setStatementToAttach(statement)
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-500 text-white px-4 py-3 text-xs font-black uppercase tracking-widest hover:bg-amber-600 transition-all cursor-pointer shadow-sm"
                        >
                          <FileUp size={15} />{' '}
                          {statement.status === 'REJECTED' ? 'Reenviar NF' : 'Anexar NF'}
                        </button>
                      )} */}

                      {statement.status === 'SUBMITTED' && (
                        <Can requirement="canReviewStatements">
                          <button
                            type="button"
                            disabled={transitionMutation.isPending}
                            onClick={() =>
                              transitionMutation.mutate({
                                id: statement.id,
                                action: 'START_REVIEW',
                              })
                            }
                            className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-primary text-white px-4 py-3 text-xs font-black uppercase tracking-widest hover:bg-primary-hover transition-all cursor-pointer shadow-sm"
                          >
                            <Play size={15} /> Iniciar Análise
                          </button>
                        </Can>
                      )}

                      {statement.status === 'IN_REVIEW' && (
                        <Can requirement="canReviewStatements">
                          <>
                            <button
                              type="button"
                              disabled={transitionMutation.isPending}
                              onClick={() => setStatementToApprove(statement)}
                              title="Aprovar Fatura"
                              className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl border border-border p-3 text-text-muted hover:border-green-500 hover:text-green-500 transition-colors cursor-pointer"
                            >
                              <CheckCircle2 size={18} />
                              <span className="text-xs font-black uppercase">Aprovar</span>
                            </button>
                            <button
                              type="button"
                              disabled={transitionMutation.isPending}
                              onClick={() => {
                                setStatementToReject(statement)
                                setRejectionReasonInput('')
                              }}
                              title="Rejeitar Fatura"
                              className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl border border-border p-3 text-text-muted hover:border-red-500 hover:text-red-500 transition-colors cursor-pointer"
                            >
                              <Ban size={18} />
                              <span className="text-xs font-black uppercase">Rejeitar</span>
                            </button>
                          </>
                        </Can>
                      )}

                      {statement.status === 'APPROVED' && (
                        <Can requirement="canReviewStatements">
                          <button
                            type="button"
                            onClick={() => setInvoiceToConfirm(statement)}
                            className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-green-600 text-white px-4 py-3 text-xs font-black uppercase tracking-widest hover:bg-green-700 transition-all cursor-pointer shadow-sm"
                          >
                            <Check size={15} /> Confirmar Pagamento
                          </button>
                        </Can>
                      )}

                      {isPaid && (
                        <span className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-green-500/10 text-green-600 px-4 py-3 text-xs font-black uppercase tracking-widest">
                          <CheckCircle2 size={15} /> Paga
                        </span>
                      )}

                      {/* Popover / Dropdown de Outras Ações */}
                      <button
                        type="button"
                        data-popover-trigger="true"
                        onClick={() =>
                          setPopoverOpenId(isPopoverOpen ? null : statement.invoiceCode)
                        }
                        className="size-11 rounded-2xl border border-border bg-page/80 flex items-center justify-center text-text-base hover:border-primary/50 transition-all cursor-pointer shrink-0"
                      >
                        <MoreVertical size={18} />
                      </button>

                      {isPopoverOpen && (
                        <div
                          data-popover-menu="true"
                          className={`absolute right-0 z-50 w-52 rounded-2xl border border-border bg-card p-2 shadow-2xl animate-in fade-in zoom-in-95 duration-150 ${
                            monthlyStatements.indexOf(statement) === monthlyStatements.length - 1
                              ? 'bottom-14'
                              : 'top-14'
                          }`}
                        >
                          {statement.status !== 'PENDING_ATTACHMENT' && (
                            <button
                              type="button"
                              onClick={async () => {
                                setPopoverOpenId(null)
                                if (statement.attachment?.url) {
                                  window.open(statement.attachment.url, '_blank')
                                  return
                                }
                                try {
                                  const detail = await getStatementDetail(statement.id)
                                  if (detail.attachment?.url) {
                                    window.open(detail.attachment.url, '_blank')
                                  } else {
                                    notify.error(
                                      'Documento indisponível',
                                      'A URL pré-assinada do documento não foi retornada.',
                                    )
                                  }
                                } catch {
                                  notify.error('Erro ao obter documento da fatura')
                                }
                              }}
                              className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-text-base hover:bg-page transition-colors w-full text-left cursor-pointer"
                            >
                              <Eye size={15} className="text-primary" /> Abrir / Baixar NF
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              setPopoverOpenId(null)
                              try {
                                const detail = await getStatementDetail(statement.id)
                                const [, monthNum] = detail.period.split('-')
                                const monthIndex = parseInt(monthNum, 10) - 1
                                setActiveStatementDetail({
                                  id: detail.id,
                                  month: months[monthIndex] ?? detail.period,
                                  consumedGifts: detail.consumedCount,
                                  invoiceAmount: detail.totalDueCents / 100,
                                  invoiceCode: `FAT-${detail.period}`,
                                  status: detail.status,
                                  attachment: detail.attachment,
                                  rejectionReason: detail.reason ?? detail.rejectionReason,
                                  totalDueCents: detail.totalDueCents,
                                  billedTo: detail.billedTo,
                                  // O detalhe RESOLVE o anexo: `null` é "não há NF", não
                                  // "não sei" — `?.present` daria `undefined`, e
                                  // `approvalBlockersFor` deixaria a aprovação passar.
                                  hasAttachment: detail.attachment?.present ?? false,
                                })
                              } catch {
                                setActiveStatementDetail(statement)
                              }
                            }}
                            className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-text-base hover:bg-page transition-colors w-full text-left cursor-pointer"
                          >
                            <FileText size={15} className="text-primary" /> Ver Detalhes
                          </button>
                          {/* {(statement.status === 'PENDING_ATTACHMENT' ||
                            statement.status === 'REJECTED') && (
                            <button
                              type="button"
                              onClick={() => {
                                setStatementToAttach(statement)
                                setPopoverOpenId(null)
                              }}
                              className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-amber-600 hover:bg-amber-500/10 transition-colors w-full text-left cursor-pointer"
                            >
                              <FileUp size={15} />{' '}
                              {statement.status === 'REJECTED' ? 'Reenviar NF' : 'Anexar NF'}
                            </button>
                          )} */}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div className="hidden md:block w-full overflow-hidden">
            <table className="w-full table-fixed text-left">
              <thead className="bg-page/60 border-b border-border">
                <tr>
                  <th className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted">
                    Mês
                  </th>
                  <th className="w-[12%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-center">
                    Consumidos
                  </th>
                  {canViewMonetaryTotals && (
                    <th className="w-[16%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-right">
                      Valor
                    </th>
                  )}
                  <th className="w-[16%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-center">
                    Status
                  </th>
                  <th className="w-[28%] px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-right">
                    Ação
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {monthlyStatements.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canViewMonetaryTotals ? 5 : 4}
                      className="px-6 py-8 text-center text-sm font-semibold text-text-muted"
                    >
                      Nenhum extrato encontrado para este estabelecimento.
                    </td>
                  </tr>
                ) : (
                  monthlyStatements.map((statement) => {
                    const isPaid = statement.status === 'PAID'
                    const isPopoverOpen = popoverOpenId === statement.invoiceCode

                    return (
                      <tr
                        key={statement.invoiceCode}
                        className="hover:bg-primary/5 transition-colors"
                      >
                        <td className="px-3 lg:px-6 py-5">
                          <div className="flex items-center gap-3">
                            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                              <FileText size={18} />
                            </div>
                            <div>
                              <p className="font-black text-text-base">{statement.month}</p>
                              <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mt-0.5">
                                {statement.invoiceCode}
                              </p>
                              {statement.rejectionReason && (
                                <p className="mt-1.5 text-[11px] text-red-500 font-semibold flex items-center gap-1">
                                  <Ban size={12} className="shrink-0" />
                                  <span>Motivo: {statement.rejectionReason}</span>
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 lg:px-6 py-5 text-center font-black text-text-base">
                          {statement.consumedGifts}
                        </td>
                        {canViewMonetaryTotals && (
                          <td className="px-3 lg:px-6 py-5 text-right font-black text-primary">
                            {statement.invoiceAmount.toLocaleString('pt-BR', {
                              style: 'currency',
                              currency: 'BRL',
                            })}
                          </td>
                        )}
                        <td className="px-3 lg:px-6 py-5 text-center">
                          <InvoiceStatus status={statement.status} />
                        </td>
                        <td className="px-3 lg:px-6 py-5 text-right relative">
                          <div className="inline-flex items-center justify-end gap-2">
                            {/* Ação Direta Principal de Acordo com o Status */}
                            {/* {(statement.status === 'PENDING_ATTACHMENT' ||
                              statement.status === 'REJECTED' ||
                              !statement.status) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setStatementToAttach(statement)
                                }}
                                title={
                                  statement.status === 'REJECTED'
                                    ? 'Reenviar Nota Fiscal com correções'
                                    : 'Anexar Nota Fiscal'
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/10 text-amber-600 border border-amber-500/20 px-3.5 py-2 text-[10px] font-black uppercase hover:bg-amber-500/20 transition-all cursor-pointer"
                              >
                                <FileUp size={14} />{' '}
                                {statement.status === 'REJECTED' ? 'Reenviar NF' : 'Anexar NF'}
                              </button>
                            )} */}

                            {statement.status === 'SUBMITTED' && (
                              <Can requirement="canReviewStatements">
                                <button
                                  type="button"
                                  disabled={transitionMutation.isPending}
                                  onClick={() =>
                                    transitionMutation.mutate({
                                      id: statement.id,
                                      action: 'START_REVIEW',
                                    })
                                  }
                                  title="Iniciar análise da fatura"
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary text-white px-3.5 py-2 text-[10px] font-black uppercase hover:bg-primary-hover transition-all cursor-pointer shadow-sm"
                                >
                                  <Play size={14} /> Analisar
                                </button>
                              </Can>
                            )}

                            {statement.status === 'IN_REVIEW' && (
                              <Can requirement="canReviewStatements">
                                <>
                                  <button
                                    type="button"
                                    disabled={transitionMutation.isPending}
                                    onClick={() => setStatementToApprove(statement)}
                                    title="Aprovar Fatura"
                                    className="rounded-xl border border-border p-2 text-text-muted hover:border-green-500 hover:text-green-500 transition-colors cursor-pointer"
                                  >
                                    <CheckCircle2 size={18} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={transitionMutation.isPending}
                                    onClick={() => {
                                      setStatementToReject(statement)
                                      setRejectionReasonInput('')
                                    }}
                                    title="Rejeitar Fatura"
                                    className="rounded-xl border border-border p-2 text-text-muted hover:border-red-500 hover:text-red-500 transition-colors cursor-pointer"
                                  >
                                    <Ban size={18} />
                                  </button>
                                </>
                              </Can>
                            )}

                            {statement.status === 'APPROVED' && (
                              <Can requirement="canReviewStatements">
                                <button
                                  type="button"
                                  onClick={() => setInvoiceToConfirm(statement)}
                                  title="Confirmar pagamento"
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-green-600 text-white px-3.5 py-2 text-[10px] font-black uppercase hover:bg-green-700 transition-all cursor-pointer shadow-sm"
                                >
                                  <Check size={14} /> Pagar
                                </button>
                              </Can>
                            )}

                            {isPaid && (
                              <span className="inline-flex items-center gap-1 text-xs font-black text-green-600">
                                <Check size={14} /> Paga
                              </span>
                            )}

                            {/* Popover / Dropdown de Outras Ações */}
                            <button
                              type="button"
                              data-popover-trigger="true"
                              onClick={() =>
                                setPopoverOpenId(isPopoverOpen ? null : statement.invoiceCode)
                              }
                              title="Mais opções"
                              className="size-8 rounded-xl border border-border bg-page/60 flex items-center justify-center text-text-base hover:border-primary/50 transition-all cursor-pointer"
                            >
                              <MoreVertical size={15} />
                            </button>

                            {isPopoverOpen && (
                              <div
                                data-popover-menu="true"
                                className={`absolute right-6 z-50 w-52 rounded-2xl border border-border bg-card p-2 shadow-2xl text-left animate-in fade-in zoom-in-95 duration-150 ${
                                  monthlyStatements.indexOf(statement) ===
                                  monthlyStatements.length - 1
                                    ? 'bottom-12'
                                    : 'top-14'
                                }`}
                              >
                                {statement.status !== 'PENDING_ATTACHMENT' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setPopoverOpenId(null)
                                      if (statement.attachment?.url) {
                                        window.open(statement.attachment.url, '_blank')
                                        return
                                      }
                                      try {
                                        const detail = await getStatementDetail(statement.id)
                                        if (detail.attachment?.url) {
                                          window.open(detail.attachment.url, '_blank')
                                        } else {
                                          notify.error(
                                            'Documento indisponível',
                                            'A URL pré-assinada não foi retornada.',
                                          )
                                        }
                                      } catch {
                                        notify.error('Erro ao obter documento da fatura')
                                      }
                                    }}
                                    className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-text-base hover:bg-page transition-colors w-full text-left cursor-pointer"
                                  >
                                    <Eye size={15} className="text-primary" /> Abrir / Baixar NF
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    setPopoverOpenId(null)
                                    try {
                                      const detail = await getStatementDetail(statement.id)
                                      const [, monthNum] = detail.period.split('-')
                                      const monthIndex = parseInt(monthNum, 10) - 1
                                      setActiveStatementDetail({
                                        id: detail.id,
                                        month: months[monthIndex] ?? detail.period,
                                        consumedGifts: detail.consumedCount,
                                        invoiceAmount: detail.totalDueCents / 100,
                                        invoiceCode: `FAT-${detail.period}`,
                                        status: detail.status,
                                        attachment: detail.attachment,
                                        rejectionReason: detail.reason ?? detail.rejectionReason,
                                        totalDueCents: detail.totalDueCents,
                                        billedTo: detail.billedTo,
                                        // Mesmo motivo do mapeamento acima: `null` é "não há NF".
                                        hasAttachment: detail.attachment?.present ?? false,
                                      })
                                    } catch {
                                      setActiveStatementDetail(statement)
                                    }
                                  }}
                                  className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-text-base hover:bg-page transition-colors w-full text-left cursor-pointer"
                                >
                                  <FileText size={15} className="text-primary" /> Ver Detalhes
                                </button>
                                {/* {(statement.status === 'PENDING_ATTACHMENT' ||
                                  statement.status === 'REJECTED') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setStatementToAttach(statement)
                                      setPopoverOpenId(null)
                                    }}
                                    className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-amber-600 hover:bg-amber-500/10 transition-colors w-full text-left cursor-pointer"
                                  >
                                    <FileUp size={15} />{' '}
                                    {statement.status === 'REJECTED' ? 'Reenviar NF' : 'Anexar NF'}
                                  </button>
                                )} */}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          <PaginationControl
            total={statementsQuery.data?.total ?? 0}
            page={statementsList.page}
            limit={statementsList.limit}
            onPageChange={statementsList.setPage}
            onLimitChange={statementsList.setLimit}
          />
        </div>
      </section>

      <Can perform="canManageMasterData" capability="establishmentWrites" requirePagana>
        {showStatusModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-[32px] border border-border bg-card p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-start justify-between gap-4">
                <div
                  className={`flex size-12 items-center justify-center rounded-2xl ${establishment.active ? 'bg-red-500/10 text-red-500' : 'bg-green-500/10 text-green-500'}`}
                >
                  <AlertCircle size={24} />
                </div>
                <button
                  type="button"
                  onClick={() => setShowStatusModal(false)}
                  aria-label="Fechar"
                  className="p-2 text-text-muted hover:text-primary"
                >
                  <X size={18} />
                </button>
              </div>
              <h3 className="mt-5 text-2xl font-black tracking-tighter text-text-base">
                {establishment.active ? 'Desativar' : 'Ativar'} empreendimento?
              </h3>
              <p className="mt-2 text-sm font-medium leading-relaxed text-text-muted">
                Confirme a alteração de status de{' '}
                <strong className="text-text-base">{establishment.name}</strong>.{' '}
                {establishment.active && 'O registro e seu histórico não serão excluídos.'}
              </p>
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setShowStatusModal(false)}
                  className="rounded-2xl border border-border px-5 py-3 text-xs font-black uppercase text-text-base"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={statusMutation.isPending}
                  onClick={() => statusMutation.mutate(establishment.active)}
                  className={`rounded-2xl px-5 py-3 text-xs font-black uppercase text-white disabled:opacity-50 ${establishment.active ? 'bg-red-600' : 'bg-green-600'}`}
                >
                  {statusMutation.isPending
                    ? 'Salvando...'
                    : establishment.active
                      ? 'Desativar'
                      : 'Ativar'}
                </button>
              </div>
            </div>
          </div>
        )}
      </Can>

      {invoiceToConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-card border border-border rounded-[32px] p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-4">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <FileText size={22} />
              </div>
              <button
                onClick={() => setInvoiceToConfirm(null)}
                className="text-text-muted hover:text-primary transition-colors p-2"
              >
                <X size={18} />
              </button>
            </div>

            <h3 className="text-2xl font-black tracking-tighter text-text-base mt-5">
              Confirmar pagamento?
            </h3>
            <p className="text-sm text-text-muted font-medium mt-2 leading-relaxed">
              Confirme que a GAV Resorts realizou o repasse da fatura de{' '}
              <strong className="text-text-base">{invoiceToConfirm.month}</strong> para o
              estabelecimento <strong className="text-text-base">{establishment.name}</strong>.
            </p>

            <div className="rounded-3xl bg-page/50 border border-border/50 p-4 mt-5 space-y-3">
              <div className="flex justify-between gap-4 text-sm">
                <span className="font-bold text-text-muted">Fatura</span>
                <span className="font-black text-text-base">{invoiceToConfirm.invoiceCode}</span>
              </div>
              <div className="flex justify-between gap-4 text-sm">
                <span className="font-bold text-text-muted">Brindes consumidos</span>
                <span className="font-black text-text-base">{invoiceToConfirm.consumedGifts}</span>
              </div>
              <div className="flex justify-between gap-4 text-sm">
                <span className="font-bold text-text-muted">Valor</span>
                <span className="font-black text-primary">
                  {invoiceToConfirm.invoiceAmount.toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
              <button
                onClick={() => setInvoiceToConfirm(null)}
                className="cursor-pointer rounded-2xl border border-border bg-page/60 px-5 py-3 text-xs font-black uppercase tracking-widest text-text-base hover:border-primary/50 transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={transitionMutation.isPending}
                onClick={handleConfirmPayment}
                className="cursor-pointer rounded-2xl bg-primary px-5 py-3 text-xs font-black uppercase tracking-widest text-white hover:bg-primary-hover transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {transitionMutation.isPending ? 'Processando...' : 'Confirmar pagamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Aprovação de fatura (GAV): mesmo modal e mesma rota do fechamento
          mensal em lote (PP-73) — checklist de conferência e senha, com um
          id só. */}
      {statementToApprove && (
        <BatchConfirmDialog
          action="APPROVE"
          statements={[toApprovalCandidate(statementToApprove)]}
          refusal={approveRefusal}
          submitting={approveMutation.isPending}
          onCancel={() => {
            setStatementToApprove(null)
            setApproveRefusal(null)
          }}
          onConfirm={(extra) => void runApprove(extra)}
        />
      )}

      {/* Modal de Rejeição de Fatura (GAV) */}
      {statementToReject && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-card border border-border rounded-[32px] p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-4">
              <div className="w-12 h-12 rounded-2xl bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
                <Ban size={22} />
              </div>
              <button
                onClick={() => setStatementToReject(null)}
                className="text-text-muted hover:text-primary transition-colors p-2"
              >
                <X size={18} />
              </button>
            </div>

            <h3 className="text-2xl font-black tracking-tighter text-text-base mt-5">
              Rejeitar Fatura?
            </h3>
            <p className="text-sm text-text-muted font-medium mt-2 leading-relaxed">
              Informe o motivo da rejeição. A fatura retornará para o status{' '}
              <strong className="text-text-base">REJECTED</strong> para que o parceiro possa
              reenviar o documento corrigido.
            </p>

            <div className="mt-4">
              <label className="mb-2 block text-xs font-black uppercase text-text-muted">
                Motivo da Rejeição (obrigatório)
              </label>
              <textarea
                rows={3}
                value={rejectionReasonInput}
                onChange={(e) => setRejectionReasonInput(e.target.value)}
                placeholder="Ex: Nota fiscal ilegível — reenvie o documento digitalizado."
                className="w-full rounded-2xl border border-border bg-page p-4 text-sm text-text-base outline-none focus:border-primary transition-all resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
              <button
                type="button"
                onClick={() => setStatementToReject(null)}
                className="cursor-pointer rounded-2xl border border-border px-5 py-3 text-xs font-black uppercase tracking-widest text-text-base hover:bg-page transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!rejectionReasonInput.trim() || transitionMutation.isPending}
                onClick={() => {
                  if (rejectionReasonInput.trim()) {
                    transitionMutation.mutate({
                      id: statementToReject.id,
                      action: 'REJECT',
                      reason: rejectionReasonInput.trim(),
                    })
                  }
                }}
                className="cursor-pointer rounded-2xl bg-red-600 px-5 py-3 text-xs font-black uppercase tracking-widest text-white hover:bg-red-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {transitionMutation.isPending ? 'Enviando...' : 'Rejeitar Fatura'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Anexo de Nota Fiscal (Parceiro / Operador) */}
      {/* {statementToAttach && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-card border border-border rounded-[32px] p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                <FileUp size={22} />
              </div>
              <button
                onClick={() => {
                  setStatementToAttach(null)
                  setSelectedFile(null)
                }}
                className="text-text-muted hover:text-primary transition-colors p-2 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <h3 className="text-2xl font-black tracking-tighter text-text-base mt-5">
              {statementToAttach.status === 'REJECTED'
                ? 'Reenviar Nota Fiscal Corrigida'
                : 'Enviar Nota Fiscal'}
            </h3>
            <p className="text-sm text-text-muted font-medium mt-2 leading-relaxed">
              {statementToAttach.status === 'REJECTED'
                ? `Envie um novo arquivo de Nota Fiscal para corrigir a rejeição do extrato de `
                : `Selecione o arquivo digital (PDF ou Imagem) da Nota Fiscal referente à fatura de `}
              <strong className="text-text-base">{statementToAttach.month}</strong>.
            </p>

            <div className="mt-5">
              <label className="mb-2 block text-xs font-black uppercase text-text-muted">
                Selecione o Documento (PDF ou Imagem)
              </label>

              <div className="relative border-2 border-dashed border-border hover:border-primary/50 rounded-2xl p-6 text-center transition-all bg-page/40 group">
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null
                    setSelectedFile(file)
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />

                <div className="flex flex-col items-center gap-2">
                  <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
                    <FileUp size={20} />
                  </div>
                  {selectedFile ? (
                    <div className="text-left w-full bg-card p-3 rounded-xl border border-border">
                      <p className="text-xs font-bold text-text-base truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-[10px] font-semibold text-text-muted mt-0.5">
                        {(selectedFile.size / 1024 / 1024).toFixed(2)} MB •{' '}
                        {selectedFile.type || 'Documento'}
                      </p>
                    </div>
                  ) : (
                    <>
                      <p className="text-xs font-bold text-text-base">
                        Clique aqui ou arraste o arquivo da Nota Fiscal
                      </p>
                      <p className="text-[10px] font-semibold text-text-muted">
                        Formatos aceitos: PDF, PNG, JPG (máx. 10MB)
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
              <button
                type="button"
                onClick={() => {
                  setStatementToAttach(null)
                  setSelectedFile(null)
                }}
                className="cursor-pointer rounded-2xl border border-border px-5 py-3 text-xs font-black uppercase tracking-widest text-text-base hover:bg-page transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!selectedFile || isUploading || attachMutation.isPending}
                onClick={handleUploadAndAttach}
                className="cursor-pointer rounded-2xl bg-amber-500 px-5 py-3 text-xs font-black uppercase tracking-widest text-white hover:bg-amber-600 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isUploading || attachMutation.isPending ? 'Enviando NF...' : 'Enviar Documento'}
              </button>
            </div>
          </div>
        </div>
      )} */}

      {/* Popover / Modal de Gestão da Fatura e Ciclo de Vida */}
      {activeStatementDetail && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveStatementDetail(null)
          }}
        >
          <div className="w-full max-w-lg bg-card border border-border/80 rounded-3xl p-6 sm:p-7 shadow-2xl overflow-y-auto max-h-[90vh] flex flex-col justify-between animate-in zoom-in-95 duration-200">
            <div>
              {/* Header do Popover */}
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-border/60">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-primary bg-primary/10 px-2.5 py-1 rounded-lg">
                      {activeStatementDetail.invoiceCode}
                    </span>
                    <InvoiceStatus status={activeStatementDetail.status} />
                  </div>
                  <h3 className="text-xl font-black tracking-tighter text-text-base mt-2">
                    Extrato de {activeStatementDetail.month}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStatementDetail(null)}
                  className="size-9 rounded-xl bg-page border border-border flex items-center justify-center text-text-muted hover:text-text-base hover:border-primary/50 transition-all cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Stepper de Progresso do Ciclo de Vida */}
              <div className="py-5 border-b border-border/60">
                <p className="text-[11px] font-black uppercase tracking-widest text-text-muted mb-3">
                  Progresso da Fatura
                </p>
                <div className="grid grid-cols-4 gap-2 relative">
                  {[
                    {
                      label: 'Nota Fiscal',
                      icon: <FileUp size={15} />,
                      active: Boolean(activeStatementDetail.attachment?.present),
                    },
                    {
                      label: 'Submetido',
                      icon: <Clock size={15} />,
                      active:
                        activeStatementDetail.status === 'SUBMITTED' ||
                        activeStatementDetail.status === 'IN_REVIEW' ||
                        activeStatementDetail.status === 'APPROVED' ||
                        activeStatementDetail.status === 'PAID',
                    },
                    {
                      label: 'Aprovado',
                      icon: <FileCheck size={15} />,
                      active:
                        activeStatementDetail.status === 'APPROVED' ||
                        activeStatementDetail.status === 'PAID',
                    },
                    {
                      label: 'Pago',
                      icon: <CheckCircle2 size={15} />,
                      active: activeStatementDetail.status === 'PAID',
                    },
                  ].map((step, idx) => (
                    <div key={idx} className="flex flex-col items-center text-center gap-1.5">
                      <div
                        className={`size-9 rounded-xl flex items-center justify-center transition-all ${
                          step.active
                            ? 'bg-primary text-white shadow-md shadow-primary/20 scale-105'
                            : 'bg-page border border-border text-text-muted'
                        }`}
                      >
                        {step.icon}
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-tight ${step.active ? 'text-text-base' : 'text-text-muted'}`}
                      >
                        {step.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Informações da Fatura */}
              <div className="grid grid-cols-2 gap-3 py-5">
                <div className="rounded-2xl bg-page/50 border border-border/50 p-3.5">
                  <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                    Brindes Consumidos
                  </p>
                  <p className="text-lg font-black text-text-base mt-0.5">
                    {activeStatementDetail.consumedGifts.toLocaleString('pt-BR')}
                  </p>
                </div>

                {canViewMonetaryTotals && (
                  <div className="rounded-2xl bg-page/50 border border-border/50 p-3.5">
                    <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                      Valor a Repassar
                    </p>
                    <p className="text-lg font-black text-primary mt-0.5">
                      {activeStatementDetail.invoiceAmount.toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      })}
                    </p>
                  </div>
                )}
              </div>

              {/* Alerta de Rejeição */}
              {activeStatementDetail.rejectionReason && (
                <div className="rounded-2xl bg-red-500/10 border border-red-500/20 p-3.5 mb-5">
                  <p className="text-xs font-black uppercase text-red-500 flex items-center gap-1.5">
                    <Ban size={14} /> Devolvido para Correção
                  </p>
                  <p className="text-xs font-medium text-red-600 dark:text-red-400 mt-1">
                    {activeStatementDetail.rejectionReason}
                  </p>
                </div>
              )}

              {/* Bloco do Documento / Nota Fiscal */}
              <div className="rounded-2xl border border-border/70 bg-page/40 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="size-9 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                      <FileText size={18} />
                    </div>
                    <div>
                      <h4 className="text-xs font-black uppercase text-text-base">
                        Documento Fiscal (NF)
                      </h4>
                      <p className="text-[11px] font-medium text-text-muted">
                        {activeStatementDetail.attachment?.present
                          ? 'Nota fiscal anexada com sucesso'
                          : 'Pendente de envio'}
                      </p>
                    </div>
                  </div>

                  {
                    activeStatementDetail.attachment?.present ? (
                      <button
                        type="button"
                        onClick={async () => {
                          if (activeStatementDetail.attachment?.url) {
                            window.open(activeStatementDetail.attachment.url, '_blank')
                            return
                          }
                          try {
                            const detail = await getStatementDetail(activeStatementDetail.id)
                            if (detail.attachment?.url) {
                              window.open(detail.attachment.url, '_blank')
                            } else {
                              notify.error(
                                'Documento indisponível',
                                'A URL pré-assinada não foi retornada.',
                              )
                            }
                          } catch {
                            notify.error('Erro ao obter documento da fatura')
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-black uppercase text-white hover:bg-primary-hover transition-all shadow-sm cursor-pointer"
                      >
                        <Eye size={14} /> Abrir NF
                      </button>
                    ) : null
                    /*
                    <button
                      type="button"
                      onClick={() => {
                        setStatementToAttach(activeStatementDetail)
                        setActiveStatementDetail(null)
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 text-white px-3.5 py-2 text-xs font-black uppercase hover:bg-amber-600 transition-all cursor-pointer"
                    >
                      <FileUp size={14} /> Anexar NF
                    </button>
                    */
                  }
                </div>
              </div>
            </div>

            {/* Rodapé com Ações do Ciclo */}
            <div className="pt-5 border-t border-border/60 mt-5 flex flex-wrap gap-2.5">
              {activeStatementDetail.status === 'SUBMITTED' && (
                <Can requirement="canReviewStatements">
                  <button
                    type="button"
                    disabled={transitionMutation.isPending}
                    onClick={async () => {
                      await transitionMutation.mutateAsync({
                        id: activeStatementDetail.id,
                        action: 'START_REVIEW',
                      })
                      setActiveStatementDetail(null)
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-primary-hover transition-all cursor-pointer shadow-md shadow-primary/20"
                  >
                    <Play size={15} /> Iniciar Análise da GAV
                  </button>
                </Can>
              )}

              {activeStatementDetail.status === 'IN_REVIEW' && (
                <Can requirement="canReviewStatements">
                  <div className="grid grid-cols-2 gap-2.5 w-full">
                    <button
                      type="button"
                      disabled={transitionMutation.isPending}
                      onClick={() => {
                        setStatementToApprove(activeStatementDetail)
                        setActiveStatementDetail(null)
                      }}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-green-700 transition-all cursor-pointer shadow-md shadow-green-600/20"
                    >
                      <Check size={15} /> Aprovar Fatura
                    </button>
                    <button
                      type="button"
                      disabled={transitionMutation.isPending}
                      onClick={() => {
                        setStatementToReject(activeStatementDetail)
                        setActiveStatementDetail(null)
                      }}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-red-700 transition-all cursor-pointer shadow-md shadow-red-600/20"
                    >
                      <Ban size={15} /> Rejeitar Fatura
                    </button>
                  </div>
                </Can>
              )}

              {activeStatementDetail.status === 'APPROVED' && (
                <Can requirement="canReviewStatements">
                  <button
                    type="button"
                    onClick={() => {
                      setInvoiceToConfirm(activeStatementDetail)
                      setActiveStatementDetail(null)
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-green-700 transition-all cursor-pointer shadow-md shadow-green-600/20"
                  >
                    <Check size={15} /> Confirmar Pagamento
                  </button>
                </Can>
              )}

              <button
                type="button"
                onClick={() => setActiveStatementDetail(null)}
                className="w-full rounded-xl border border-border px-4 py-2.5 text-xs font-black uppercase text-text-muted hover:text-text-base hover:bg-page transition-all cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function InvoiceStatus({ status }: { status: StatementStatus }) {
  let label: string
  let colorClass: string

  switch (status) {
    case 'PAID':
      label = 'Pago'
      colorClass = 'bg-green-500/10 text-green-500'
      break
    case 'APPROVED':
      label = 'Aprovado'
      colorClass = 'bg-emerald-500/10 text-emerald-600'
      break
    case 'SUBMITTED':
    case 'IN_REVIEW':
      label = 'Em Análise'
      colorClass = 'bg-blue-500/10 text-blue-500'
      break
    case 'REJECTED':
      label = 'Rejeitado'
      colorClass = 'bg-red-500/10 text-red-500'
      break
    case 'PENDING_ATTACHMENT':
      label = 'Pendente NF'
      colorClass = 'bg-amber-500/10 text-amber-500'
      break
    case 'OPEN':
      label = 'Em Aberto'
      colorClass = 'bg-slate-500/10 text-slate-500'
      break
    default:
      label = 'Fatura fechada'
      colorClass = 'bg-orange-500/10 text-orange-500'
      break
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${colorClass}`}
    >
      {label}
    </span>
  )
}
