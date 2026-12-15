function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function getRelativePeriod(monthsDelta: number): string {
  const now = new Date()
  const d = new Date(now.getFullYear(), now.getMonth() + monthsDelta, 1)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`
}

export function daysAgoIso(days: number, hour = 14, minute = 30): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}

export function daysFromNowIso(days: number, hour = 23, minute = 59): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  d.setHours(hour, minute, 59, 0)
  return d.toISOString()
}

export function periodDayIso(monthsDelta: number, day: number, hour = 12): string {
  const now = new Date()
  const d = new Date(now.getFullYear(), now.getMonth() + monthsDelta, day, hour, 0, 0, 0)
  return d.toISOString()
}

export const CURRENT_PERIOD = getRelativePeriod(0)
export const PREV_PERIOD = getRelativePeriod(-1)
export const TWO_MONTHS_AGO_PERIOD = getRelativePeriod(-2)
export const THREE_MONTHS_AGO_PERIOD = getRelativePeriod(-3)
export const NEXT_PERIOD = getRelativePeriod(1)
