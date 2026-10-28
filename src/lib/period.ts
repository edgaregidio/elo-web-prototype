/**
 * Períodos de competência (`AAAA-MM`), o formato com que a API identifica o
 * mês de um extrato. Strings nesse formato comparam em ordem cronológica
 * pela ordem lexicográfica, e é isso que `clampPeriod`/`isPeriodWithin` usam.
 */

/** O primeiro mês em que o Elo operou — nenhum seletor oferece antes disso. */
export const FIRST_PERIOD = '2025-01'

const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

export const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const

/** O mês corrente, `AAAA-MM`, no relógio de quem está na tela. */
export function currentPeriod(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

/**
 * O mês mais recente que pode ter extrato: o mais tardio entre o mês local e o
 * mês em UTC. A API resolve o período do extrato em UTC (veja
 * `consumed-day-groups.ts`), e na noite do último dia do mês em São Paulo o
 * extrato do mês seguinte já existe — o relógio local ainda não chegou lá.
 */
export function latestStatementPeriod(now: Date = new Date()): string {
  const local = currentPeriod(now)
  const utc = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
  return utc > local ? utc : local
}

export function isPeriod(value: string | null | undefined): value is string {
  return typeof value === 'string' && PERIOD_PATTERN.test(value)
}

export function isPeriodWithin(value: string, min: string, max: string): boolean {
  return isPeriod(value) && value >= min && value <= max
}

export function clampPeriod(value: string, min: string, max: string): string {
  if (value < min) return min
  if (value > max) return max
  return value
}

/** `2026-08` → `Agosto/2026`. Um valor fora do formato volta como veio. */
export function formatPeriodLabel(period: string): string {
  if (!isPeriod(period)) return period
  const [year, month] = period.split('-')
  return `${MONTH_NAMES[Number(month) - 1]}/${year}`
}
