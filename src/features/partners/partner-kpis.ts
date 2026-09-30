import type { StatementListItem, StatementStatus } from '../statements/types/statement.types'

const DAY_MS = 86_400_000

/** Status em que o repasse já foi enviado mas ainda não foi pago. */
export const PENDING_PAYMENT_STATUSES = ['SUBMITTED', 'IN_REVIEW', 'APPROVED'] as const

/**
 * Dias para considerar "NF pendente há mais de N dias" e "em análise há mais
 * de N dias". Constante por ora; vira configuração no futuro.
 */
export const PENDENCY_DAYS_THRESHOLD = 7

export type Pendency = {
  statementId: string
  period: string
  kind: 'PENDING_ATTACHMENT' | 'REJECTED' | 'IN_REVIEW'
  days: number
  reason: string | null
}

export type AgingBuckets = {
  cents: { upTo30: number; from31to60: number; over60: number }
  counts: { upTo30: number; from31to60: number; over60: number }
}

/** Sem período selecionado (`null`), usa o fallback como mês único. */
export function periodRange(period: string | null, fallback: string): { from: string; to: string } {
  const p = period ?? fallback
  return { from: p, to: p }
}

/** Dias inteiros entre `from` e `now`; nunca negativo. Data inválida resulta em 0. */
export function diffInDays(from: string, now: Date): number {
  const diff = Math.floor((now.getTime() - new Date(from).getTime()) / DAY_MS)
  return Number.isFinite(diff) ? Math.max(0, diff) : 0
}

export function sumRepasseCents(statements: StatementListItem[]): number {
  return statements.reduce((acc, s) => acc + s.totalDueCents, 0)
}

export function sumPendingPaymentCents(statements: StatementListItem[]): number {
  const pending: readonly StatementStatus[] = PENDING_PAYMENT_STATUSES
  return statements
    .filter((s) => pending.includes(s.status))
    .reduce((acc, s) => acc + s.totalDueCents, 0)
}

export function agingBuckets(statements: StatementListItem[], now: Date): AgingBuckets {
  const result: AgingBuckets = {
    cents: { upTo30: 0, from31to60: 0, over60: 0 },
    counts: { upTo30: 0, from31to60: 0, over60: 0 },
  }
  for (const s of statements) {
    // Sem `closedAt` o extrato ainda não fechou: não há idade a medir. (Diferente
    // de buildPendencies, que usa `statusChangedAt` como fallback.)
    if (s.status === 'PAID' || !s.closedAt) continue
    const days = diffInDays(s.closedAt, now)
    const key = days <= 30 ? 'upTo30' : days <= 60 ? 'from31to60' : 'over60'
    result.cents[key] += s.totalDueCents
    result.counts[key] += 1
  }
  return result
}

export function buildPendencies(statements: StatementListItem[], now: Date): Pendency[] {
  const out: Pendency[] = []
  for (const s of statements) {
    if (s.status === 'PENDING_ATTACHMENT') {
      // Idade conta desde o fechamento; sem `closedAt`, usa `statusChangedAt`
      // para não esconder uma pendência devida pelo parceiro.
      const days = diffInDays(s.closedAt ?? s.statusChangedAt, now)
      if (days > PENDENCY_DAYS_THRESHOLD) {
        out.push({ statementId: s.id, period: s.period, kind: 'PENDING_ATTACHMENT', days, reason: null })
      }
    } else if (s.status === 'REJECTED') {
      out.push({
        statementId: s.id,
        period: s.period,
        kind: 'REJECTED',
        days: diffInDays(s.statusChangedAt, now),
        reason: s.rejectionReason ?? s.reason ?? null,
      })
    } else if (s.status === 'IN_REVIEW') {
      const days = diffInDays(s.statusChangedAt, now)
      if (days > PENDENCY_DAYS_THRESHOLD) {
        out.push({ statementId: s.id, period: s.period, kind: 'IN_REVIEW', days, reason: null })
      }
    }
  }
  return out.sort((a, b) => b.days - a.days)
}
