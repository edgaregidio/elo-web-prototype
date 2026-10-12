import type { StatementFlow } from './use-statement-flow'

/**
 * Renderiza os modais do fluxo de extrato (popover de gestão, aprovar,
 * rejeitar, confirmar pagamento). Quem usa `useStatementFlow` coloca este
 * componente uma vez na página e só chama `flow.openStatement(row)` etc.
 */
export function StatementFlowModals({ flow }: { flow: Pick<StatementFlow, 'modals'> }) {
  return <>{flow.modals}</>
}
