/** Extratos aguardando NF há mais de N dias contam como pendência (D-T16-9, ponto para o dono). */
export const AWAITING_INVOICE_DAYS = 7
/** "Vouchers a vencer em N dias" do Operacional. */
export const EXPIRING_DAYS = 7
/** Páginas lidas para as contagens feitas no cliente (a API não tem o filtro por data). */
export const AWAITING_INVOICE_PAGE = 200
export const EXPIRING_PAGE = 50

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Quantos itens de uma página ORDENADA passam do corte, e se a contagem é
 * só um piso ("200+": a página encheu e todos passaram, pode haver mais).
 */
export function countPastCutoff<T>(
  items: T[],
  total: number,
  date: (item: T) => string | null | undefined,
  passes: (ms: number) => boolean,
): { count: number; atLeast: boolean } {
  const count = items.filter((item) => {
    const value = date(item)
    return value ? passes(new Date(value).getTime()) : false
  }).length
  return { count, atLeast: count === items.length && total > items.length }
}

export function olderThanDays(nowMs: number, days: number) {
  return (ms: number) => ms < nowMs - days * DAY_MS
}

export function withinNextDays(nowMs: number, days: number) {
  return (ms: number) => ms >= nowMs && ms <= nowMs + days * DAY_MS
}

export function formatCount({ count, atLeast }: { count: number; atLeast: boolean }): string {
  return `${count.toLocaleString('pt-BR')}${atLeast ? '+' : ''}`
}
