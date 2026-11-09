import type { BadgeTone } from '../../components/list/StatusBadge'
import { formatPeriodLabel } from '../../lib/period'
import { statementPagePath } from '../statements/statement-routes'
import type { StatementStatus } from '../statements/types/statement.types'
import type {
  StatementWindow,
  StatementWindowHistoryEntry,
  StatementWindowSituation,
} from './types/statement-window.types'

/** O valor de `closingDay` que a API entende como "último dia do mês". */
export const LAST_CLOSING_DAY = 'last'

export const CLOSING_DAYS: readonly number[] = Array.from({ length: 31 }, (_, i) => i + 1)

/** `null` = último dia do mês, o padrão do cadastro. */
export function closingDayLabel(day: number | null): string {
  return day === null ? 'Último dia do mês' : `Dia ${day}`
}

/**
 * A data em que o período corrente fecha, `dd/mm/aaaa`.
 *
 * `nextStatementCloseAt` é o fim EXCLUSIVO da janela em UTC: para o dia 20 é
 * 00:00 UTC do dia 21. O dia a mostrar é o último dia DENTRO da janela, então
 * recua um milissegundo e lê a data em UTC — ler o instante cru no fuso de quem
 * está na tela daria 21 para quem estivesse a leste de UTC.
 */
export function closingDateOf(nextStatementCloseAt: string): string {
  const lastInstant = new Date(new Date(nextStatementCloseAt).getTime() - 1)
  return lastInstant.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

/** A troca agendada (`Dia 20 a partir de Novembro/2026`), ou `null` sem troca. */
export function scheduledChangeLabel(
  closingWindow: Pick<StatementWindow, 'pendingClosingDay' | 'effectiveFrom'>,
): string | null {
  if (!closingWindow.effectiveFrom) return null
  return `${closingDayLabel(closingWindow.pendingClosingDay)} a partir de ${formatPeriodLabel(closingWindow.effectiveFrom)}`
}

export const SITUATION_LABELS: Record<StatementWindowSituation, string> = {
  AWAITING_INVOICE: 'Aguardando NF do parceiro',
  INVOICE_RECEIVED: 'NF recebida',
  SETTLED: 'Quitado',
  // Parceiro que ainda não teve fechamento (resposta de 23/10 em PP-138).
  OPEN_WINDOW: 'Sem fechamento ainda',
}

export function situationTone(situation: StatementWindowSituation): BadgeTone {
  switch (situation) {
    case 'AWAITING_INVOICE':
      return 'amber'
    case 'SETTLED':
      return 'green'
    default:
      return 'slate'
  }
}

/** Os status que fazem a situação ser `AWAITING_INVOICE` (espelha a API). */
const AWAITING_INVOICE_STATUSES: readonly StatementStatus[] = ['PENDING_ATTACHMENT', 'REJECTED']

/**
 * Para onde leva o atalho "Enviar NF" de uma linha, ou `null` quando não há
 * NF pendente. Um extrato pendente só: a página DELE (`?extrato=`, que o mês
 * pode ter outros extratos, um por sala — PP-197), já com o envio aberto. Se
 * a NF já está anexada e só falta mandar para análise, o envio não abre (o
 * painel só o abre sem anexo): a página mostra "Enviar para análise". Mais de
 * um pendente: o atalho leva ao Fechamento mensal filtrado no parceiro e no
 * período, onde cada extrato tem a sua linha.
 */
export function sendInvoiceHref(closingWindow: StatementWindow): string | null {
  const closed = closingWindow.lastClosedPeriod
  if (!closed) return null
  const pending = closed.statements.filter((s) => AWAITING_INVOICE_STATUSES.includes(s.status))
  if (pending.length === 0) return null
  if (pending.length === 1) {
    const [statement] = pending
    const path = statementPagePath(
      closingWindow.establishmentId,
      closed.period,
      statement.statementId,
    )
    return statement.hasAttachment ? path : `${path}&nf=enviar`
  }
  const params = new URLSearchParams({
    period: closed.period,
    establishment: closingWindow.establishmentId,
  })
  return `/financeiro/fechamento?${params.toString()}`
}

/** "Dia 20 → Último dia do mês", para a gaveta de histórico. */
export function historyChangeLabel(entry: StatementWindowHistoryEntry): string {
  return `${closingDayLabel(entry.from)} → ${closingDayLabel(entry.to)}`
}

/** `AAAA-MM-DD` → `dd/mm/aaaa`, sem passar por `Date` (que mudaria o dia no fuso). */
function formatIsoDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-')
  return `${day}/${month}/${year}`
}

/** As duas linhas de uma entrada da gaveta de histórico. */
export function historyEntryLines(entry: StatementWindowHistoryEntry): {
  title: string
  detail: string
} {
  switch (entry.change) {
    case 'SCHEDULE_CANCELLED':
      return {
        title: 'Troca agendada cancelada',
        detail: `${historyChangeLabel(entry)} · desde ${formatPeriodLabel(entry.effectiveFrom)}`,
      }
    case 'CLOSED_EARLY': {
      // Encerramento antecipado (PP-355): o dia não muda, o período fecha antes.
      const early = entry.earlyClose
      const dates = early
        ? ` em ${formatIsoDate(early.endDate)} (fecharia em ${formatIsoDate(early.originalEndDate)})`
        : ''
      return {
        title: `${formatPeriodLabel(entry.effectiveFrom)} encerrado antes do dia`,
        detail: `Encerrado${dates}${early?.reason ? ` · ${early.reason}` : ''}`,
      }
    }
    default:
      return {
        title: historyChangeLabel(entry),
        detail: `A partir de ${formatPeriodLabel(entry.effectiveFrom)}`,
      }
  }
}
