import { useRef, useState, type ReactNode } from 'react'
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
  /** Os modais do fluxo; renderizar uma vez na página (ver `StatementFlowModals`). */
  modals: ReactNode
}

/**
 * Fluxo de uma fatura de parceiro: popover de gestão, aprovar, rejeitar (motivo
 * obrigatório) e confirmar pagamento, todos pelo PATCH /statements/{id}. Na
 * aba Financeiro (PP-102), a única porta de entrada é `openStatement` — as
 * transições em si (análise, aprovar/rejeitar, pagar) só abrem a partir dos
 * botões do próprio popover (`<Can requirement="canReviewStatements">`), não
 * de ações por linha da tabela (que a página antiga tinha e esta não repete).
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
  // Guarda o id do último clique em `openStatement` (abaixo): sem isso, uma
  // resposta atrasada do GET de um extrato anterior pode sobrescrever o
  // popover de um clique mais recente.
  const openingIdRef = useRef<string | null>(null)

  useEscapeKey(() => setInvoiceToConfirm(null), !!invoiceToConfirm)
  useEscapeKey(() => setStatementToApprove(null), !!statementToApprove)
  useEscapeKey(() => setStatementToReject(null), !!statementToReject)
  // Fecha o popover E solta `openingIdRef` juntos: sem isso, uma resposta
  // atrasada do GET de `openStatement` (ver abaixo) acha `openingIdRef.current`
  // ainda igual ao id fechado e reabre o popover por cima do que veio depois
  // (Esc, ou qualquer uma das ações do próprio popover).
  const closePopover = () => {
    openingIdRef.current = null
    setActiveStatementDetail(null)
  }
  useEscapeKey(closePopover, !!activeStatementDetail)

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
      const closeIfSame = (current: MonthlyStatement | null) => {
        if (current?.id !== variables.id) return current
        if (openingIdRef.current === variables.id) openingIdRef.current = null
        return null
      }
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
    // Abre com os dados da própria linha na hora — sem isso, o clique não dá
    // feedback nenhum até o GET resolver.
    openingIdRef.current = statement.id
    setActiveStatementDetail(statement)
    try {
      const detail = await getStatementDetail(statement.id)
      if (openingIdRef.current === statement.id) {
        setActiveStatementDetail(toMonthlyStatement(detail))
      }
    } catch {
      // Mantém os dados da linha, já exibidos.
    }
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
          onClose={closePopover}
          onStartReview={() =>
            transitionMutation.mutate(
              { id: activeStatementDetail.id, action: 'START_REVIEW' },
              { onSuccess: closePopover },
            )
          }
          onApprove={() => {
            setStatementToApprove(activeStatementDetail)
            closePopover()
          }}
          // Igual ao original: do popover o motivo não é zerado aqui.
          onReject={() => {
            setStatementToReject(activeStatementDetail)
            closePopover()
          }}
          onConfirmPayment={() => {
            setInvoiceToConfirm(activeStatementDetail)
            closePopover()
          }}
        />
      )}
    </>
  )

  return { openStatement, modals }
}
