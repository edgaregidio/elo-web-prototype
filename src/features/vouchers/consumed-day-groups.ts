import type { Voucher } from './types/voucher.types'
import { isQuantitativeVoucher } from './voucher-value'

/**
 * O fuso do NEGÓCIO, fixo — nunca o fuso do navegador, para dois operadores
 * em fusos diferentes não verem dias diferentes para o mesmo uso.
 *
 * Não é o fuso do servidor: lá, `period` (o mês do extrato e o filtro
 * `period` de `GET /vouchers`) é resolvido em UTC, de propósito —
 * `monthRange`/`currentPeriod` em `pagana-catalog-apps`. As duas regras
 * convivem assim: o MÊS de um voucher é o do extrato (UTC), e o DIA em que
 * ele aparece dentro desse mês é o de São Paulo, o mesmo que a coluna "Uso"
 * mostra. Na borda do mês elas se afastam: um uso entre 21h e 0h de São
 * Paulo no último dia do mês já é o mês seguinte em UTC, então entra no
 * extrato seguinte e, nele, aparece sob o último dia do mês anterior.
 */
export const STATEMENT_TIMEZONE = 'America/Sao_Paulo'
const DAY_KEY_FORMATTER = new Intl.DateTimeFormat('en-CA', { timeZone: STATEMENT_TIMEZONE })
const DAY_LABEL_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: STATEMENT_TIMEZONE,
})

/**
 * `yyyy-mm-dd` no fuso do negócio, a partir de um ISO — a chave do
 * agrupamento por dia.
 */
export function dayKey(iso: string): string {
  return DAY_KEY_FORMATTER.format(new Date(iso))
}

/** Rótulo `dd/mm/aaaa` no MESMO fuso de `dayKey` — nunca o fuso do navegador. */
export function dayLabel(iso: string): string {
  return DAY_LABEL_FORMATTER.format(new Date(iso))
}

/**
 * Referência quantitativa: a linha existe para ser CONTADA, nunca somada.
 * Ver `Voucher.quantitativeReference` (o campo da API, PP-94).
 */
export function isQuantitativeReference(voucher: Voucher): boolean {
  // Uma regra só (PP-25): a mesma de `VoucherValue`, para a linha, o subtotal
  // e a célula de valor nunca discordarem.
  return isQuantitativeVoucher(voucher)
}

export interface DayGroup {
  key: string
  label: string
  rows: Voucher[]
  subtotalCents: number
  /**
   * O grupo toca a borda da página (primeira linha de uma página que não é
   * a primeira, ou última linha de uma página com mais depois) — o subtotal
   * pode não ser o do dia inteiro, só o que coube nesta página.
   */
  partial: boolean
}

/**
 * Agrupa as linhas DA PÁGINA por dia de uso, na ordem em que chegaram (o
 * servidor já ordena por `consumedAt`, então dias consecutivos não se
 * intercalam). Um voucher sem `consumedAt` — o filtro aceita qualquer
 * status, não só CONSUMED — fica fora de qualquer grupo; `undated` os
 * devolve à parte, na ordem original.
 *
 * O subtotal do dia soma só as linhas financeiras: uma referência
 * quantitativa aparece no dia dela, mas não move o subtotal — do mesmo jeito
 * que não move o total do rodapé (`sumCents` vem sem ela do servidor).
 *
 * `page` identifica se o primeiro/último grupo pode ser só um PEDAÇO do dia
 * (a outra parte ficou numa página vizinha): o primeiro grupo é parcial
 * quando `offset > 0` (há página anterior, e o dia pode ter começado nela);
 * o último é parcial quando a página não chega ao fim do recorte
 * (`offset + items.length < total`, e o dia pode continuar na próxima).
 */
export function groupByDay(
  items: Voucher[],
  page: { offset: number; total: number },
): { groups: DayGroup[]; undated: Voucher[] } {
  const groups: DayGroup[] = []
  const undated: Voucher[] = []
  const indexByKey = new Map<string, number>()

  for (const voucher of items) {
    if (!voucher.consumedAt) {
      undated.push(voucher)
      continue
    }
    const key = dayKey(voucher.consumedAt)
    const cents = isQuantitativeReference(voucher) ? 0 : voucher.valueSnapshotCents
    const existingIndex = indexByKey.get(key)
    if (existingIndex === undefined) {
      indexByKey.set(key, groups.length)
      groups.push({
        key,
        label: dayLabel(voucher.consumedAt),
        rows: [voucher],
        subtotalCents: cents,
        partial: false,
      })
    } else {
      groups[existingIndex].rows.push(voucher)
      groups[existingIndex].subtotalCents += cents
    }
  }

  if (groups.length > 0) {
    if (page.offset > 0) groups[0].partial = true
    if (page.offset + items.length < page.total) groups[groups.length - 1].partial = true
  }

  return { groups, undated }
}
