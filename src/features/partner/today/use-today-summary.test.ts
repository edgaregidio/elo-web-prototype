import { describe, expect, it } from 'vitest'
import { summarizeToday } from './use-today-summary'

describe('summarizeToday', () => {
  it('contagem sempre; total só com permissão e valor presente', () => {
    const r = { total: 9, totals: { count: 7, sumCents: 500, quantitativeCount: 0 } }
    expect(summarizeToday(r, true)).toEqual({ count: 7, totalCents: 500 })
    expect(summarizeToday(r, false)).toEqual({ count: 7 })
  })

  it('ausente não é zero; sem totals cai no total da lista', () => {
    expect(summarizeToday({ total: 4, totals: { count: 4, quantitativeCount: 0 } }, true)).toEqual({
      count: 4,
    })
    expect(summarizeToday({ total: 4 }, true)).toEqual({ count: 4 })
  })

  it('um sumCents zero verdadeiro é mostrado; NaN não', () => {
    expect(
      summarizeToday({ total: 1, totals: { count: 1, sumCents: 0, quantitativeCount: 1 } }, true),
    ).toEqual({ count: 1, totalCents: 0 })
    expect(
      summarizeToday(
        { total: 1, totals: { count: 1, sumCents: Number.NaN, quantitativeCount: 0 } },
        true,
      ),
    ).toEqual({ count: 1 })
  })
})
