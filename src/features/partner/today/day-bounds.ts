/**
 * O dia de negócio é o de `America/Sao_Paulo`, como `period` no servidor — nunca
 * o fuso do navegador: um check-in perto da meia-noite cairia no dia errado.
 */
export const PARTNER_TIMEZONE = 'America/Sao_Paulo'

const DAY_FORMATTER = new Intl.DateTimeFormat('en-CA', { timeZone: PARTNER_TIMEZONE })
const OFFSET_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: PARTNER_TIMEZONE,
  timeZoneName: 'longOffset',
})
const TIME_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: PARTNER_TIMEZONE,
})

const DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: PARTNER_TIMEZONE,
})

/** `+hh:mm` do fuso nesse instante ("GMT-03:00" -> "-03:00"). */
function offsetAt(instant: Date): string {
  const raw = OFFSET_FORMATTER.formatToParts(instant).find((p) => p.type === 'timeZoneName')?.value
  const match = raw?.match(/GMT([+-]\d{2}:\d{2})/)
  return match ? match[1] : '+00:00'
}

/** `AAAA-MM-DD` do dia em São Paulo. */
export function saoPauloDay(instant: Date): string {
  return DAY_FORMATTER.format(instant)
}

/** Meia-noite (início) de um `AAAA-MM-DD` de São Paulo, como instante UTC. */
function startOfDay(ymd: string): Date {
  const approx = new Date(`${ymd}T12:00:00Z`)
  return new Date(`${ymd}T00:00:00${offsetAt(approx)}`)
}

function nextDay(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/**
 * Limites do dia de `now` para `consumedFrom` (inclusivo) / `consumedTo`
 * (exclusivo), em ISO UTC.
 */
export function todayBounds(now: Date = new Date()): { from: string; to: string } {
  const day = saoPauloDay(now)
  return {
    from: startOfDay(day).toISOString(),
    to: startOfDay(nextDay(day)).toISOString(),
  }
}

/** `dd/mm/aaaa - HH:mm` de um instante, em São Paulo (o fuso do aparelho não conta). */
export function formatDateTimeSaoPaulo(iso?: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return `${DATE_FORMATTER.format(date)} - ${TIME_FORMATTER.format(date)}`
}

/** `HH:mm` de um instante, em São Paulo. */
export function formatTimeSaoPaulo(iso?: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '—' : TIME_FORMATTER.format(date)
}
