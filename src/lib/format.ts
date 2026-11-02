export function formatDate(iso?: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  const dateStr = date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  const timeStr = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  return `${dateStr} - ${timeStr}`
}

export function formatCentsBRL(cents?: number | null): string {
  if (cents === null || cents === undefined) return '—'
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

/**
 * "há N min" / "há N h" / "ontem" / "há N dias" (PP-91, o sino). A partir de
 * sete dias, a data curta: um aviso velho não precisa de contagem. Menos de
 * um minuto — ou um instante no FUTURO, por relógio adiantado de um lado —
 * é "agora", nunca um número negativo.
 */
export function formatRelative(iso?: string | null, now: Date = new Date()): string {
  if (!iso) return '—'
  const at = new Date(iso).getTime()
  if (Number.isNaN(at)) return '—'
  const elapsed = now.getTime() - at
  if (elapsed < MINUTE_MS) return 'agora'
  if (elapsed < HOUR_MS) return `há ${Math.floor(elapsed / MINUTE_MS)} min`
  if (elapsed < DAY_MS) return `há ${Math.floor(elapsed / HOUR_MS)} h`
  const days = Math.floor(elapsed / DAY_MS)
  if (days === 1) return 'ontem'
  if (days < 7) return `há ${days} dias`
  return formatDate(iso)
}
