/** O motivo da rejeição de um extrato, numa precedência só — usado pela
 * Visão geral (pendências) e pelo popover de gestão, pra nunca mostrarem
 * textos diferentes para o mesmo extrato. */
export function rejectionReasonOf(stmt: {
  reason?: string | null
  rejectionReason?: string | null
}) {
  return stmt.reason ?? stmt.rejectionReason ?? null
}
