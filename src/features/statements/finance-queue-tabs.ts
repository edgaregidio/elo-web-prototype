import type { StatementStatus } from './types/statement.types'

/**
 * As 7 abas do PP-428 — a fila inteira é só isto reagrupado. "A fechar" junta
 * `OPEN`/`CLOSED`: são status da projeção automática, não do fluxo de revisão
 * (mesmo recorte de `NOT_CLOSED_STATUSES`, monthly-closing.ts), mas aqui viram
 * aba própria em vez de sumirem, porque a fila é o lugar de notar que o
 * fechamento automático não rodou para aquele parceiro.
 */
export const FINANCE_QUEUE_TABS: readonly {
  key: string
  label: string
  statuses: readonly StatementStatus[]
}[] = [
  { key: 'A_FECHAR', label: 'A fechar', statuses: ['OPEN', 'CLOSED'] },
  { key: 'PENDING_ATTACHMENT', label: 'Aguardando NF', statuses: ['PENDING_ATTACHMENT'] },
  { key: 'SUBMITTED', label: 'NF recebida', statuses: ['SUBMITTED'] },
  { key: 'IN_REVIEW', label: 'Em análise', statuses: ['IN_REVIEW'] },
  { key: 'APPROVED', label: 'Aprovadas', statuses: ['APPROVED'] },
  { key: 'PAID', label: 'Pagas', statuses: ['PAID'] },
  { key: 'REJECTED', label: 'Rejeitadas', statuses: ['REJECTED'] },
]

/** `/financeiro?status=<aba>`: a aba da fila (o parâmetro é `status`, não `aba`). */
export function financeQueueHref(tabKey: string): string {
  return `/financeiro?status=${encodeURIComponent(tabKey)}`
}
