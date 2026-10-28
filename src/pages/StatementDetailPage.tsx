import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, Check, CheckCircle2, Clock, FileCheck, FileUp, Play } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { Can } from '../features/auth/components/Can'
import { usePermission } from '../features/auth/hooks/use-permission'
import { getEstablishment } from '../features/establishments/api/establishments-api'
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
import { StatementInvoicePanel } from '../features/statements/components/StatementInvoicePanel'
import { attachmentAvailability } from '../features/statements/statement-mappers'
import {
  isRejectionReasonSendable,
  normalizeRejectionReason,
} from '../features/statements/rejection-reason'
import { describeStatementTransitionError } from '../features/statements/transition-statement-error'
import type { StatementTransitionAction } from '../features/statements/types/statement.types'
import { ConfirmPaymentModal } from '../features/partners/statement-flow/ConfirmPaymentModal'
import { InvoiceStatus } from '../features/partners/statement-flow/InvoiceStatus'
import { detailToMonthlyStatement } from '../features/partners/statement-flow/monthly-statement'
import { RejectStatementModal } from '../features/partners/statement-flow/RejectStatementModal'
import { ApiError } from '../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { formatCentsBRL } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'

/** A tradução da recusa de leitura — a frase é da tela, nunca o texto cru do servidor. */
const READ_ERRORS = {
  byCode: {
    ...COMMON_API_ERROR_MESSAGES,
    FORBIDDEN_ESTABLISHMENT: 'Este parceiro está fora do seu vínculo.',
    FORBIDDEN_STRUCTURE: 'Este parceiro está fora da sua estrutura.',
  },
  byStatus: {
    400: 'Parâmetros inválidos.',
    403: 'Seu perfil não tem acesso a este extrato.',
  },
  fallback: 'Não foi possível carregar o extrato.',
} as const

const TRANSITION_LABELS: Record<StatementTransitionAction, string> = {
  SUBMIT: 'Extrato submetido para análise',
  START_REVIEW: 'Análise iniciada',
  APPROVE: 'Extrato aprovado',
  REJECT: 'Extrato devolvido/rejeitado',
  MARK_PAID: 'Extrato marcado como pago',
}

/**
 * Página de um extrato (PP-428, parte B): `GET /statements` lê por `id`, e a
 * rota desta página — `financeiro/extratos/:establishmentId/:period` — é
 * legível por humanos de propósito, então o `id` é resolvido uma vez aqui
 * (não é um parâmetro da URL).
 *
 * As ações do ciclo (iniciar análise, aprovar, rejeitar, confirmar pagamento)
 * eram só do popover "Gestão da Fatura" da aba Financeiro do parceiro, que
 * saiu dali (PP-428 parte D). Esta página reusa as MESMAS peças
 * (`StatementInvoicePanel`, `BatchConfirmDialog`, `RejectStatementModal`,
 * `ConfirmPaymentModal`) com a MESMA lógica de mutação, só que como conteúdo
 * de página — sem a sobreposição do popover — e sem o controle de "qual
 * linha está aberta": aqui só existe UM extrato, e uma transição que o move
 * de status é só mais um refetch, não um fechamento de popover.
 */
export function StatementDetailPage() {
  const { establishmentId = '', period = '' } = useParams<{
    establishmentId: string
    period: string
  }>()
  const queryClient = useQueryClient()
  const { canViewMonetaryTotals } = usePermission()

  const establishmentQuery = useQuery({
    queryKey: queryKeys.establishments.detail(establishmentId),
    queryFn: () => getEstablishment(establishmentId),
    enabled: Boolean(establishmentId),
  })

  const resolveQuery = useQuery({
    queryKey: queryKeys.statements.list({ establishment: establishmentId, period, limit: 1 }),
    queryFn: () => listStatements({ establishment: establishmentId, period, limit: 1 }),
    enabled: Boolean(establishmentId) && Boolean(period),
  })
  const statementId = resolveQuery.data?.items[0]?.id

  const detailQuery = useQuery({
    queryKey: queryKeys.statements.detail(statementId ?? ''),
    queryFn: () => getStatementDetail(statementId as string),
    enabled: Boolean(statementId),
  })

  const [invoiceToConfirm, setInvoiceToConfirm] = useState(false)
  const [approving, setApproving] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [rejectionReasonInput, setRejectionReasonInput] = useState('')
  const [approveRefusal, setApproveRefusal] = useState<string | null>(null)

  const transitionMutation = useMutation({
    mutationFn: ({ action, reason }: { action: StatementTransitionAction; reason?: string }) =>
      transitionStatement(statementId as string, { action, reason }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (updated, variables) => {
      queryClient.setQueryData(queryKeys.statements.detail(statementId as string), updated)
      await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
      setInvoiceToConfirm(false)
      setRejecting(false)
      setRejectionReasonInput('')
      notify.success(TRANSITION_LABELS[variables.action] ?? 'Status do extrato atualizado')
    },
    onError: async (err, variables) => {
      // A ação entra para o 400 do REJECT falar do limite do motivo (PP-471).
      const { title, description } = describeStatementTransitionError(err, variables.action)
      notify.error(title, description)
      // Transição ilegal (409) ou extrato sumido (404): a página está com
      // dados velhos (outra aba já mudou o status) — refaz a leitura para os
      // botões oferecerem só o que a API aceita agora.
      const isStaleRow =
        err instanceof ApiError &&
        (err.code === 'STATEMENT_ILLEGAL_TRANSITION' || err.status === 404)
      if (!isStaleRow) return
      await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
      setInvoiceToConfirm(false)
      setRejecting(false)
    },
  })

  const approveMutation = useMutation({
    mutationFn: transitionStatementsBatch,
    // O erro é tratado no próprio catch abaixo; sem a flag, o default do
    // MutationCache mostraria um segundo toast por cima.
    meta: { skipGlobalErrorToast: true },
  })

  const statement = detailQuery.data ? detailToMonthlyStatement(detailQuery.data) : null

  const toApprovalCandidate = (): ApprovalCandidate => ({
    id: statementId as string,
    establishmentName: establishmentQuery.data?.name ?? statementId ?? '',
    totalDueCents: statement?.invoiceAmountCents ?? 0,
    billedTo: statement?.billedTo,
    hasAttachment: statement?.hasAttachment,
  })

  /**
   * A aprovação unitária passa pela MESMA rota de lote do fechamento mensal
   * (`POST /statements/transitions`, PP-70), com um id só — garante que esta
   * página e a tela de fechamento em lote nunca divergem na exigência de
   * senha e checklist para aprovar.
   */
  const runApprove = async (extra: { password?: string }) => {
    if (!statementId) return
    setApproveRefusal(null)
    try {
      const result = await approveMutation.mutateAsync({
        statementIds: [statementId],
        action: 'APPROVE',
        password: extra.password,
      })
      const [item] = result.items
      setApproving(false)
      if (item?.outcome === 'REFUSED') {
        // `'single'`: o pedido levou só este extrato, não há "demais" (PP-22).
        notify.error('Extrato não aprovado', describeBatchItemFailure(item, 'single'))
      } else if (item?.outcome === 'APPLIED') {
        notify.success('Extrato aprovado')
      } else {
        // Uma resposta sem o item não confirma a aprovação (PP-22) — a mesma
        // regra do menu da linha do Fechamento.
        notify.error(
          'Extrato não aprovado',
          'A resposta não confirmou a aprovação deste extrato. Confira o status na página.',
        )
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
    } catch (err) {
      const described = describeBatchRequestRefusal(err, 'APPROVE', 'single')
      // A recusa de senha mantém o modal ABERTO — fechá-lo obrigaria a
      // refazer a conferência inteira por um erro de digitação.
      if (described.password) {
        setApproveRefusal(described.description)
      } else {
        setApproving(false)
        notify.error(described.title, described.description)
      }
    }
  }

  const handleConfirmPayment = () => {
    transitionMutation.mutate({ action: 'MARK_PAID' })
  }

  const readError = resolveQuery.isError
    ? describeApiError(resolveQuery.error, READ_ERRORS)
    : detailQuery.isError
      ? describeApiError(detailQuery.error, READ_ERRORS)
      : null

  const notFound =
    resolveQuery.isSuccess && resolveQuery.data.items.length === 0 ? true : false

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10 max-w-3xl">
      <header className="flex flex-col gap-4">
        <Link
          to="/financeiro"
          className="inline-flex w-fit items-center gap-2 text-xs font-black uppercase tracking-widest text-text-muted hover:text-primary transition-colors"
        >
          <ArrowLeft size={16} />
          Voltar para o financeiro
        </Link>
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Extrato{establishmentQuery.data ? ` — ${establishmentQuery.data.name}` : ''}
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Competência {period}
          </p>
        </div>
      </header>

      {readError && (
        <div role="alert" className="rounded-[28px] border border-border bg-card/40 p-10 text-center">
          <p className="text-sm font-bold text-red-500">{readError}</p>
          <button
            type="button"
            onClick={() => {
              void resolveQuery.refetch()
              void detailQuery.refetch()
            }}
            className="mt-3 text-sm font-black text-primary cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {!readError && notFound && (
        <div className="rounded-[28px] border border-border bg-card/40 p-10 text-center">
          <p className="text-sm font-bold text-text-base">
            Não encontramos um extrato deste parceiro nesta competência.
          </p>
        </div>
      )}

      {!readError && !notFound && (resolveQuery.isPending || detailQuery.isPending) && (
        <div className="h-64 rounded-[28px] bg-border/60 animate-pulse" />
      )}

      {!readError && !notFound && statement && (
        <div className="rounded-[28px] md:rounded-[32px] border border-border bg-card/40 p-5 md:p-7 shadow-sm flex flex-col gap-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-border/60">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-primary bg-primary/10 px-2.5 py-1 rounded-lg">
                  {statement.invoiceCode}
                </span>
                <InvoiceStatus status={statement.status} />
              </div>
              <h2 className="text-xl font-black tracking-tighter text-text-base mt-2">
                Extrato de {statement.month}
              </h2>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-black uppercase tracking-widest text-text-muted mb-3">
              Progresso do extrato
            </p>
            <div className="grid grid-cols-4 gap-2">
              {[
                {
                  label: 'Nota Fiscal',
                  icon: <FileUp size={15} />,
                  active:
                    !!statement.attachment &&
                    attachmentAvailability(statement.attachment) === 'PRESENT',
                },
                {
                  label: 'Submetido',
                  icon: <Clock size={15} />,
                  active: ['SUBMITTED', 'IN_REVIEW', 'APPROVED', 'PAID'].includes(statement.status),
                },
                {
                  label: 'Aprovado',
                  icon: <FileCheck size={15} />,
                  active: statement.status === 'APPROVED' || statement.status === 'PAID',
                },
                {
                  label: 'Pago',
                  icon: <CheckCircle2 size={15} />,
                  active: statement.status === 'PAID',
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

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-page/50 border border-border/50 p-3.5">
              <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                Brindes consumidos
              </p>
              <p className="text-lg font-black text-text-base mt-0.5">
                {statement.consumedGifts.toLocaleString('pt-BR')}
              </p>
            </div>
            {canViewMonetaryTotals && (
              <div className="rounded-2xl bg-page/50 border border-border/50 p-3.5">
                <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Valor a repassar
                </p>
                <p className="text-lg font-black text-primary mt-0.5">
                  {formatCentsBRL(statement.invoiceAmountCents)}
                </p>
              </div>
            )}
          </div>

          {statement.rejectionReason && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/20 p-3.5">
              <p className="text-xs font-black uppercase text-red-500 flex items-center gap-1.5">
                <Ban size={14} /> Devolvido para correção
              </p>
              <p className="text-xs font-medium text-red-600 dark:text-red-400 mt-1">
                {statement.rejectionReason}
              </p>
            </div>
          )}

          <StatementInvoicePanel
            statement={{
              id: statement.id,
              status: statement.status,
              attachment: statement.attachment ?? null,
            }}
            establishmentName={establishmentQuery.data?.name}
            period={statement.period}
            onChanged={(detail) =>
              queryClient.setQueryData(queryKeys.statements.detail(statement.id), detail)
            }
          />

          <div className="pt-5 border-t border-border/60 flex flex-wrap gap-2.5">
            {statement.status === 'SUBMITTED' && (
              <Can requirement="canReviewStatements">
                <button
                  type="button"
                  disabled={transitionMutation.isPending}
                  onClick={() => transitionMutation.mutate({ action: 'START_REVIEW' })}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-primary-hover transition-all cursor-pointer shadow-md shadow-primary/20"
                >
                  <Play size={15} /> Iniciar análise da GAV
                </button>
              </Can>
            )}

            {statement.status === 'IN_REVIEW' && (
              <Can requirement="canReviewStatements">
                <div className="grid grid-cols-2 gap-2.5 w-full">
                  <button
                    type="button"
                    disabled={transitionMutation.isPending}
                    onClick={() => {
                      setApproveRefusal(null)
                      setApproving(true)
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-green-700 transition-all cursor-pointer shadow-md shadow-green-600/20"
                  >
                    <Check size={15} /> Aprovar extrato
                  </button>
                  <button
                    type="button"
                    disabled={transitionMutation.isPending}
                    onClick={() => setRejecting(true)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-red-700 transition-all cursor-pointer shadow-md shadow-red-600/20"
                  >
                    <Ban size={15} /> Rejeitar extrato
                  </button>
                </div>
              </Can>
            )}

            {statement.status === 'APPROVED' && (
              <Can requirement="canReviewStatements">
                <button
                  type="button"
                  onClick={() => setInvoiceToConfirm(true)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-green-700 transition-all cursor-pointer shadow-md shadow-green-600/20"
                >
                  <Check size={15} /> Confirmar pagamento
                </button>
              </Can>
            )}
          </div>
        </div>
      )}

      {invoiceToConfirm && statement && (
        <ConfirmPaymentModal
          statement={statement}
          establishmentName={establishmentQuery.data?.name ?? ''}
          isPending={transitionMutation.isPending}
          onClose={() => setInvoiceToConfirm(false)}
          onConfirm={handleConfirmPayment}
        />
      )}

      {approving && statement && (
        <BatchConfirmDialog
          action="APPROVE"
          statements={[toApprovalCandidate()]}
          refusal={approveRefusal}
          submitting={approveMutation.isPending}
          onCancel={() => {
            setApproving(false)
            setApproveRefusal(null)
          }}
          onConfirm={(extra) => void runApprove(extra)}
        />
      )}

      {rejecting && (
        <RejectStatementModal
          reason={rejectionReasonInput}
          isPending={transitionMutation.isPending}
          onReasonChange={setRejectionReasonInput}
          onClose={() => setRejecting(false)}
          onConfirm={() => {
            // PP-471: o mesmo corte e o mesmo limite que a API aplica.
            if (isRejectionReasonSendable(rejectionReasonInput)) {
              transitionMutation.mutate({
                action: 'REJECT',
                reason: normalizeRejectionReason(rejectionReasonInput),
              })
            }
          }}
        />
      )}
    </div>
  )
}
