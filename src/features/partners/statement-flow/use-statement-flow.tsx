import { useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { notify } from '../../../components/@core/CustomToast'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { ApiError } from '../../../lib/api/api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { getEstablishment } from '../../establishments/api/establishments-api'
import {
  getStatementDetail,
  transitionStatement,
  transitionStatementsBatch,
} from '../../statements/api/statements-api'
import {
  describeBatchItemFailure,
  describeBatchRequestRefusal,
} from '../../statements/batch-transition-error'
import {
  BatchConfirmDialog,
  type ApprovalCandidate,
} from '../../statements/components/BatchConfirmDialog'
import {
  isRejectionReasonSendable,
  normalizeRejectionReason,
} from '../../statements/rejection-reason'
import { describeStatementTransitionError } from '../../statements/transition-statement-error'
import type { StatementTransitionAction } from '../../statements/types/statement.types'
import { ConfirmPaymentModal } from './ConfirmPaymentModal'
import {
  detailToMonthlyStatement,
  mergeStatementDetail,
  type MonthlyStatement,
} from './monthly-statement'
import { RejectStatementModal } from './RejectStatementModal'
import { StatementPopover } from './StatementPopover'

export interface StatementFlow {
  /** Abre o popover de gestão da fatura (busca o detalhe; sem ele, usa a linha). */
  openStatement: (statement: MonthlyStatement) => Promise<void>
  /** Os modais do fluxo; renderizar uma vez na página (ver `StatementFlowModals`). */
  modals: ReactNode
}

/**
 * Fluxo de uma fatura de parceiro: popover de gestão (com o painel da NF,
 * PP-67), rejeitar (motivo obrigatório) e confirmar pagamento pelo PATCH
 * /statements/{id}; aprovar pela rota de lote com um id só (PP-73). Na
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
  // A recusa da requisição de aprovação (senha ausente/errada/bloqueada):
  // mantém o modal aberto, ao contrário das outras recusas de transição.
  const [approveRefusal, setApproveRefusal] = useState<string | null>(null)
  // Se o `StatementInvoicePanel` embutido no popover tem um modal próprio
  // aberto (enviar/excluir/substituir NF). Os dois listeners de Esc vivem no
  // `window` sem pilha; sem isto, um Esc durante o upload fecha o popover
  // INTEIRO junto com o modal da NF, e o estado de envio vai embora com ele.
  const [nfModalOpen, setNfModalOpen] = useState(false)
  // Guarda o id do último clique em `openStatement` (abaixo): sem isso, uma
  // resposta atrasada do GET de um extrato anterior pode sobrescrever o
  // popover de um clique mais recente.
  const openingIdRef = useRef<string | null>(null)

  useEscapeKey(() => setInvoiceToConfirm(null), !!invoiceToConfirm)
  // Sem binding de Escape para a aprovação: `BatchConfirmDialog` já tem o
  // próprio, e chama `onCancel` — dois listeners fechando o mesmo modal
  // divergiriam no dia em que um dos dois ganhasse um efeito colateral extra.
  useEscapeKey(() => setStatementToReject(null), !!statementToReject)
  // Fecha o popover E solta `openingIdRef` juntos: sem isso, uma resposta
  // atrasada do GET de `openStatement` (ver abaixo) acha `openingIdRef.current`
  // ainda igual ao id fechado e reabre o popover por cima do que veio depois
  // (Esc, ou qualquer uma das ações do próprio popover).
  const closePopover = () => {
    openingIdRef.current = null
    setActiveStatementDetail(null)
    setNfModalOpen(false)
  }
  useEscapeKey(closePopover, !!activeStatementDetail && !nfModalOpen)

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
    // O `onError` abaixo já mostra o toast; sem a flag, o default do
    // `MutationCache` mostraria um segundo por cima.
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
      const { title, description } = describeStatementTransitionError(err, variables.action)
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
    totalDueCents: s.invoiceAmountCents,
    billedTo: s.billedTo,
    hasAttachment: s.hasAttachment,
  })

  const closeApprove = () => {
    setStatementToApprove(null)
    setApproveRefusal(null)
  }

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
        // `'single'`: o pedido levou só esta fatura, não há "demais" (PP-324).
        notify.error('Fatura não aprovada', describeBatchItemFailure(item, 'single'))
        // Transição ilegal (409) ou fatura sumida (404): a linha ficou velha
        // (outra aba já mudou o status). Fecha também o detalhe e o pagamento
        // desta mesma fatura, igual ao `onError` do `transitionMutation`.
        if (item.code === 'STATEMENT_ILLEGAL_TRANSITION' || item.status === 404) {
          const closeIfSame = (current: MonthlyStatement | null) => {
            if (current?.id !== approvedId) return current
            if (openingIdRef.current === approvedId) openingIdRef.current = null
            return null
          }
          setActiveStatementDetail(closeIfSame)
          setInvoiceToConfirm(closeIfSame)
        }
      } else if (item?.outcome === 'APPLIED') {
        notify.success('Fatura aprovada')
      } else {
        // Uma resposta sem o item não confirma a aprovação — a mesma regra do
        // menu da linha do Fechamento.
        notify.error(
          'Fatura não aprovada',
          'A resposta não confirmou a aprovação desta fatura. Confira o status na lista.',
        )
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
    } catch (err) {
      const described = describeBatchRequestRefusal(err, 'APPROVE', 'single')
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
        setActiveStatementDetail(detailToMonthlyStatement(detail))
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
        // Mesmo modal e mesma rota do fechamento mensal em lote (PP-73):
        // checklist de conferência e senha, com um id só.
        <BatchConfirmDialog
          action="APPROVE"
          statements={[toApprovalCandidate(statementToApprove)]}
          refusal={approveRefusal}
          submitting={approveMutation.isPending}
          onCancel={closeApprove}
          onConfirm={(extra) => void runApprove(extra)}
        />
      )}

      {statementToReject && (
        <RejectStatementModal
          reason={rejectionReasonInput}
          isPending={transitionMutation.isPending}
          onReasonChange={setRejectionReasonInput}
          onClose={() => setStatementToReject(null)}
          onConfirm={() => {
            if (isRejectionReasonSendable(rejectionReasonInput)) {
              transitionMutation.mutate({
                id: statementToReject.id,
                action: 'REJECT',
                reason: normalizeRejectionReason(rejectionReasonInput),
              })
            }
          }}
        />
      )}

      {activeStatementDetail && (
        <StatementPopover
          statement={activeStatementDetail}
          establishmentName={establishmentQuery.data?.name}
          isPending={transitionMutation.isPending}
          onClose={closePopover}
          onInvoiceChanged={(detail) =>
            setActiveStatementDetail((prev) => mergeStatementDetail(prev, detail))
          }
          onInvoiceModalOpenChange={setNfModalOpen}
          onStartReview={() =>
            transitionMutation.mutate(
              { id: activeStatementDetail.id, action: 'START_REVIEW' },
              { onSuccess: closePopover },
            )
          }
          onApprove={() => {
            setApproveRefusal(null)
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
