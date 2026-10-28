import { describe, expect, it } from 'vitest'
import type { Voucher } from './types/voucher.types'
import { dayKey, dayLabel, groupByDay } from './consumed-day-groups'

function voucher(overrides: Partial<Voucher> = {}): Voucher {
  return {
    id: overrides.id ?? 'v-1',
    code: 'CODE',
    status: 'CONSUMED',
    valueSnapshotCents: 10000,
    issuedAt: '2026-07-01T12:00:00.000Z',
    expiresAt: '2026-12-31T12:00:00.000Z',
    consumedAt: '2026-07-10T15:00:00.000Z',
    ...overrides,
  }
}

describe('dayKey / dayLabel', () => {
  it('resolvem o dia no fuso do negócio, nunca em UTC', () => {
    // 02:30 UTC de 01/08 ainda é 31/07 em São Paulo (UTC-3). O servidor
    // atribui este uso ao extrato de AGOSTO (o mês é UTC), e dentro dele a
    // linha aparece sob 31/07 — o mesmo dia da coluna "Uso". Ver o comentário
    // de `STATEMENT_TIMEZONE`.
    expect(dayKey('2026-08-01T02:30:00.000Z')).toBe('2026-07-31')
    expect(dayLabel('2026-08-01T02:30:00.000Z')).toBe('31/07/2026')
  })
})

describe('groupByDay', () => {
  it('agrupa por dia de uso, na ordem de chegada, com o subtotal do dia', () => {
    const items = [
      voucher({ id: 'a', consumedAt: '2026-07-10T13:00:00.000Z', valueSnapshotCents: 1000 }),
      voucher({ id: 'b', consumedAt: '2026-07-10T20:00:00.000Z', valueSnapshotCents: 2500 }),
      voucher({ id: 'c', consumedAt: '2026-07-11T13:00:00.000Z', valueSnapshotCents: 700 }),
    ]

    const { groups, undated } = groupByDay(items, { offset: 0, total: 3 })

    expect(groups.map((g) => [g.key, g.rows.map((r) => r.id), g.subtotalCents])).toEqual([
      ['2026-07-10', ['a', 'b'], 3500],
      ['2026-07-11', ['c'], 700],
    ])
    expect(groups.every((g) => !g.partial)).toBe(true)
    expect(undated).toEqual([])
  })

  it('uma referência quantitativa entra no dia, mas soma zero no subtotal', () => {
    const items = [
      voucher({ id: 'a', valueSnapshotCents: 1000 }),
      voucher({ id: 'q', valueSnapshotCents: 9999, quantitativeReferenceSnapshot: true }),
    ]

    const { groups } = groupByDay(items, { offset: 0, total: 2 })

    expect(groups).toHaveLength(1)
    expect(groups[0].rows.map((r) => r.id)).toEqual(['a', 'q'])
    expect(groups[0].subtotalCents).toBe(1000)
  })

  it('marca como parcial o primeiro grupo quando há página anterior', () => {
    const { groups } = groupByDay([voucher()], { offset: 20, total: 21 })
    expect(groups[0].partial).toBe(true)
  })

  it('marca como parcial o último grupo quando o recorte continua na próxima página', () => {
    const items = [
      voucher({ id: 'a', consumedAt: '2026-07-10T13:00:00.000Z' }),
      voucher({ id: 'b', consumedAt: '2026-07-11T13:00:00.000Z' }),
    ]
    const { groups } = groupByDay(items, { offset: 0, total: 5 })
    expect(groups.map((g) => g.partial)).toEqual([false, true])
  })

  it('devolve à parte, na ordem original, os vouchers sem data de uso', () => {
    const items = [
      voucher({ id: 'x', consumedAt: null }),
      voucher({ id: 'a' }),
      voucher({ id: 'y', consumedAt: undefined }),
    ]
    const { groups, undated } = groupByDay(items, { offset: 0, total: 3 })
    expect(groups.flatMap((g) => g.rows.map((r) => r.id))).toEqual(['a'])
    expect(undated.map((v) => v.id)).toEqual(['x', 'y'])
  })
})
