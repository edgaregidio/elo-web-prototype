import type { QueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../lib/query/query-keys'

/**
 * Quanto esperar pela segunda releitura. A maior parte das linhas de auditoria
 * (`statement.status_changed`, `statement.closed`, `exception.adjudicated`)
 * é gravada DEPOIS, pelo consumidor da fila `voucher-audit` — a releitura
 * imediata só pega as escritas síncronas (`statement.approval_confirmed`).
 */
export const AUDIT_CONSUMER_LAG_MS = [3000, 10_000] as const

/**
 * Relê o histórico de auditoria agora e de novo depois do atraso do
 * consumidor (duas vezes: o normal e uma fila atrasada), para a ação que
 * acabou de acontecer aparecer sem recarregar a página (PP-108). As
 * releituras atrasadas só refazem consultas ativas (`invalidateQueries`).
 */
export function invalidateAuditSoon(
  queryClient: QueryClient,
  lagsMs: readonly number[] = AUDIT_CONSUMER_LAG_MS,
): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.audit.all })
  for (const lag of lagsMs) {
    setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.audit.all })
    }, lag)
  }
}
