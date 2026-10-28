/** Extratos aguardando NF há mais de N dias contam como pendência (D-T16-9, ponto para o dono). */
export const AWAITING_INVOICE_DAYS = 7
/** "Vouchers a vencer em N dias" do Operacional. */
export const EXPIRING_DAYS = 7
/** Páginas lidas para as contagens feitas no cliente (a API não tem o filtro por data). */
export const AWAITING_INVOICE_PAGE = 200
export const EXPIRING_PAGE = 50

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Quantos itens de uma página ORDENADA pela data passam do corte, e se a
 * contagem é só um piso ("200+"): há mais itens além da página e o ÚLTIMO
 * dela ainda passa — os seguintes podem passar também. Itens que não passam
 * no começo da página (um voucher já vencido cujo status ainda não virou,
 * por exemplo) não escondem os que passam depois deles.
 */
export function countPastCutoff<T>(
  items: T[],
  total: number,
  date: (item: T) => string | null | undefined,
  passes: (ms: number) => boolean,
  /**
   * O item ainda está ANTES da janela (um voucher já vencido cujo status não
   * virou): se o último da página está aí, a janela inteira pode estar nas
   * páginas seguintes — a contagem é piso, não exata.
   */
  beforeWindow?: (ms: number) => boolean,
): { count: number; atLeast: boolean } {
  const test = (item: T | undefined, predicate: (ms: number) => boolean) => {
    const value = item ? date(item) : null
    return value ? predicate(new Date(value).getTime()) : false
  }
  const ok = (item: T | undefined) => test(item, passes)
  const count = items.filter(ok).length
  const last = items[items.length - 1]
  const lastKeepsGoing = ok(last) || (beforeWindow ? test(last, beforeWindow) : false)
  return { count, atLeast: total > items.length && lastKeepsGoing }
}

export function olderThanDays(nowMs: number, days: number) {
  return (ms: number) => ms < nowMs - days * DAY_MS
}

export function beforeNow(nowMs: number) {
  return (ms: number) => ms < nowMs
}

export function withinNextDays(nowMs: number, days: number) {
  return (ms: number) => ms >= nowMs && ms <= nowMs + days * DAY_MS
}

export function formatCount({ count, atLeast }: { count: number; atLeast: boolean }): string {
  return `${count.toLocaleString('pt-BR')}${atLeast ? '+' : ''}`
}
