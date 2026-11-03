import type { BadgeTone } from '../../../components/list/StatusBadge'
import type { StatementStatus } from '../../statements/types/statement.types'

const MONTH_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

/** `AAAA-MM` por extenso ("outubro de 2026"); formato inesperado volta como veio. */
export function monthLabel(period: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return period
  return MONTH_FORMATTER.format(new Date(`${period}-01T00:00:00Z`))
}

/** Cor do selo por estado; os rótulos vêm de `STATEMENT_STATUS_LABELS` (um por estado). */
export function statementTone(status: StatementStatus): BadgeTone {
  switch (status) {
    case 'PAID':
    case 'APPROVED':
      return 'green'
    case 'REJECTED':
      return 'red'
    case 'PENDING_ATTACHMENT':
      return 'amber'
    // OPEN e CLOSED são estados normais do ciclo, não problema: neutros.
    default:
      return 'slate'
  }
}
