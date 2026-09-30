import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { notify } from '../../../components/@core/CustomToast'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { ApiError } from '../../../lib/api/api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { getEstablishment } from '../../establishments/api/establishments-api'
import { getStatementDetail, transitionStatement } from '../../statements/api/statements-api'
import { describeStatementTransitionError } from '../../statements/transition-statement-error'
import type { StatementTransitionAction } from '../../statements/types/statement.types'
import { ApproveStatementModal } from './ApproveStatementModal'
import { ConfirmPaymentModal } from './ConfirmPaymentModal'
import { toMonthlyStatement, type MonthlyStatement } from './monthly-statement'
import { RejectStatementModal } from './RejectStatementModal'
import { StatementPopover } from './StatementPopover'

export interface StatementFlow {
  /** Abre o popover de gestão da fatura (busca o detalhe; sem ele, usa a linha). */
  openStatement: (statement: MonthlyStatement) => Promise<void>
  /** Abre o modal "Aprovar Fatura?". */
  openApprove: (statement: MonthlyStatement) => void
  /** Abre o modal "Rejeitar Fatura?" com o motivo em branco. */
  openReject: (statement: MonthlyStatement) => void
  /** Abre o modal "Confirmar pagamento?". */
  openConfirmPayment: (statement: MonthlyStatement) => void
  /** START_REVIEW direto, sem modal (botões "Analisar"/"Iniciar Análise" da lista). */
  startReview: (statement: MonthlyStatement) => void
  /** Há uma transição em andamento (desabilita as ações da lista). */
  isTransitionPending: boolean
  /** Os modais do fluxo; renderizar uma vez na página (ver `StatementFlowModals`). */
  modals: ReactNode
}

/**
 * Fluxo de uma fatura de parceiro: popover de gestão, aprovar, rejeitar (motivo
 * obrigatório) e confirmar pagamento, todos pelo PATCH /statements/{id}.
 * Extraído da antiga página do parceiro (PP-102) sem mudar textos, permissões nem erros.
 */
export function useStatementFlow({ establishmentId }: { establishmentId: string }): StatementFlow {
  const queryClient = useQueryClient()
  // O modal de pagamento cita o nome do parceiro; a página já carrega este
  // mesmo detalhe, então a query sai do cache.
  const establishmentQuery = useQuery({
    queryKey: queryKeys.establishments.detail(establishmentId),
    queryFn: () => getEstablishment(establishmentId),
    enabled: Boolean(establishmentId),
  })

  const [invoiceToConfirm, setInvoiceToConfirm] = useState<MonthlyStatement | null>(null)
  const [statementToApprove, setStatementToApprove] = useState<MonthlyStatement | null>(null)
  const [statementToReject, setStatementToReject] = useState<MonthlyStatement | null>(null)
  const [activeStatementDetail, setActiveStatementDetail] = useState<MonthlyStatement | null>(null)
  const [rejectionReasonInput, setRejectionReasonInput] = useState('')

  useEscapeKey(() => setInvoiceToConfirm(null), !!invoiceToConfirm)
  useEscapeKey(() => setStatementToApprove(null), !!statementToApprove)
  useEscapeKey(() => setStatementToReject(null), !!statementToReject)
  useEscapeKey(() => setActiveStatementDetail(null), !!activeStatementDetail)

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

  // O "pago" é sempre o status da API (PATCH /statements/{id} MARK_PAID):
  // nada de marcar só no estado local, senão recarregar a página desfaz.
  const handleConfirmPayment = () => {
    if (!invoiceToConfirm) return
    transitionMutation.mutate({ id: invoiceToConfirm.id, action: 'MARK_PAID' })
  }

  const openStatement = async (statement: MonthlyStatement) => {
    try {
      const detail = await getStatementDetail(statement.id)
      setActiveStatementDetail(toMonthlyStatement(detail))
    } catch {
      setActiveStatementDetail(statement)
    }
  }

  const openReject = (statement: MonthlyStatement) => {
    setStatementToReject(statement)
    setRejectionReasonInput('')
  }

  const modals = (
    <>
      {invoiceToConfirm && (
        <ConfirmPaymentModal
          statement={invoiceToConfirm}
          establishmentName={establishmentQuery.data?.name ?? ''}
          isPending={transitionMutation.isPending}
          onClose={() => setInvoiceToConfirm(null)}
          onConfirm={handleConfirmPayment}
        />
      )}

      {statementToApprove && (
        <ApproveStatementModal
          statement={statementToApprove}
          isPending={transitionMutation.isPending}
          onClose={() => setStatementToApprove(null)}
          onConfirm={() => {
            transitionMutation.mutate({
              id: statementToApprove.id,
              action: 'APPROVE',
            })
          }}
        />
      )}

      {statementToReject && (
        <RejectStatementModal
          reason={rejectionReasonInput}
          isPending={transitionMutation.isPending}
          onReasonChange={setRejectionReasonInput}
          onClose={() => setStatementToReject(null)}
          onConfirm={() => {
            if (rejectionReasonInput.trim()) {
              transitionMutation.mutate({
                id: statementToReject.id,
                action: 'REJECT',
                reason: rejectionReasonInput.trim(),
              })
            }
          }}
        />
      )}

      {activeStatementDetail && (
        <StatementPopover
          statement={activeStatementDetail}
          isPending={transitionMutation.isPending}
          onClose={() => setActiveStatementDetail(null)}
          onStartReview={async () => {
            await transitionMutation.mutateAsync({
              id: activeStatementDetail.id,
              action: 'START_REVIEW',
            })
            setActiveStatementDetail(null)
          }}
          onApprove={() => {
            setStatementToApprove(activeStatementDetail)
            setActiveStatementDetail(null)
          }}
          // Igual ao original: do popover o motivo não é zerado aqui.
          onReject={() => {
            setStatementToReject(activeStatementDetail)
            setActiveStatementDetail(null)
          }}
          onConfirmPayment={() => {
            setInvoiceToConfirm(activeStatementDetail)
            setActiveStatementDetail(null)
          }}
        />
      )}
    </>
  )

  return {
    openStatement,
    openApprove: setStatementToApprove,
    openReject,
    openConfirmPayment: setInvoiceToConfirm,
    startReview: (statement) =>
      transitionMutation.mutate({ id: statement.id, action: 'START_REVIEW' }),
    isTransitionPending: transitionMutation.isPending,
    modals,
  }
}
