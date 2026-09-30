import { describe, expect, it } from 'vitest'
import type { StatementListItem, StatementStatus } from '../statements/types/statement.types'
import {
  PENDENCY_DAYS_THRESHOLD,
  agingBuckets,
  buildPendencies,
  diffInDays,
  periodRange,
  sumPendingPaymentCents,
  sumRepasseCents,
} from './partner-kpis'

const now = new Date('2026-09-30T12:00:00Z')
const DAY = 86_400_000
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY).toISOString()

let seq = 0
function st(over: Partial<StatementListItem> = {}): StatementListItem {
  seq += 1
  return {
    id: `s${seq}`,
    establishmentId: 'e1',
    period: '2026-08',
    status: 'OPEN',
    consumedCount: 0,
    exceptionsApprovedCount: 0,
    totalDueCents: 0,
    statusChangedAt: daysAgo(0),
    ...over,
  }
}

describe('diffInDays', () => {
  it.each([
    [0, 0],
    [1, 1],
    [30, 30],
    [-3, 0],
  ])('%i dias atrás -> %i', (n, expected) => {
    expect(diffInDays(daysAgo(n), now)).toBe(expected)
  })
  it('trunca dias parciais', () => {
    expect(diffInDays(new Date(now.getTime() - 2.9 * DAY).toISOString(), now)).toBe(2)
  })
})

describe('periodRange', () => {
  it.each([
    ['2026-09', '2026-08', { from: '2026-09', to: '2026-09' }],
    [null, '2026-08', { from: '2026-08', to: '2026-08' }],
  ])('(%s, %s)', (p, fb, expected) => {
    expect(periodRange(p, fb)).toEqual(expected)
  })
})

describe('sumRepasseCents', () => {
  it('lista vazia -> 0', () => expect(sumRepasseCents([])).toBe(0))
  it('soma exata ignorando status', () => {
    const list = [
      st({ totalDueCents: 10050, status: 'PAID' }),
      st({ totalDueCents: 2, status: 'OPEN' }),
      st({ totalDueCents: 1000, status: 'REJECTED' }),
    ]
    expect(sumRepasseCents(list)).toBe(11052)
  })
})

describe('sumPendingPaymentCents', () => {
  it.each<[StatementStatus, number]>([
    ['SUBMITTED', 100],
    ['IN_REVIEW', 100],
    ['APPROVED', 100],
    ['PAID', 0],
    ['REJECTED', 0],
    ['PENDING_ATTACHMENT', 0],
    ['OPEN', 0],
    ['CLOSED', 0],
  ])('%s -> %i', (status, expected) => {
    expect(sumPendingPaymentCents([st({ status, totalDueCents: 100 })])).toBe(expected)
  })
})

describe('agingBuckets', () => {
  it('distribui por faixa, ignorando PAID e sem closedAt', () => {
    const list = [
      st({ status: 'CLOSED', closedAt: daysAgo(0), totalDueCents: 1 }),
      st({ status: 'APPROVED', closedAt: daysAgo(30), totalDueCents: 2 }),
      st({ status: 'SUBMITTED', closedAt: daysAgo(31), totalDueCents: 4 }),
      st({ status: 'IN_REVIEW', closedAt: daysAgo(60), totalDueCents: 8 }),
      st({ status: 'REJECTED', closedAt: daysAgo(61), totalDueCents: 16 }),
      st({ status: 'PAID', closedAt: daysAgo(90), totalDueCents: 999 }),
      st({ status: 'OPEN', closedAt: null, totalDueCents: 999 }),
      st({ status: 'OPEN', totalDueCents: 999 }),
    ]
    expect(agingBuckets(list, now)).toEqual({
      cents: { upTo30: 3, from31to60: 12, over60: 16 },
      counts: { upTo30: 2, from31to60: 2, over60: 1 },
    })
  })
  it('vazio -> zeros', () => {
    expect(agingBuckets([], now)).toEqual({
      cents: { upTo30: 0, from31to60: 0, over60: 0 },
      counts: { upTo30: 0, from31to60: 0, over60: 0 },
    })
  })
})

describe('buildPendencies', () => {
  it('threshold é 7', () => expect(PENDENCY_DAYS_THRESHOLD).toBe(7))

  it.each<[StatementStatus, number, boolean]>([
    ['PENDING_ATTACHMENT', 7, false],
    ['PENDING_ATTACHMENT', 8, true],
  ])('%s fechado há %i dias -> entra=%s', (status, days, enters) => {
    const r = buildPendencies([st({ status, closedAt: daysAgo(days) })], now)
    expect(r).toHaveLength(enters ? 1 : 0)
    if (enters) expect(r[0]).toMatchObject({ kind: 'PENDING_ATTACHMENT', days })
  })

  it.each([
    [null, 7, false],
    [undefined, 7, false],
    [null, 8, true],
    [undefined, 8, true],
  ])('PENDING_ATTACHMENT sem closedAt (%s), statusChangedAt há %i dias -> entra=%s', (closedAt, days, enters) => {
    const r = buildPendencies(
      [st({ status: 'PENDING_ATTACHMENT', closedAt, statusChangedAt: daysAgo(days) })],
      now,
    )
    expect(r).toHaveLength(enters ? 1 : 0)
    if (enters) expect(r[0]).toMatchObject({ kind: 'PENDING_ATTACHMENT', days })
  })

  it.each([
    [7, false],
    [8, true],
  ])('IN_REVIEW há %i dias -> entra=%s', (days, enters) => {
    const r = buildPendencies([st({ status: 'IN_REVIEW', statusChangedAt: daysAgo(days) })], now)
    expect(r).toHaveLength(enters ? 1 : 0)
    if (enters) expect(r[0]).toMatchObject({ kind: 'IN_REVIEW', days })
  })

  it('REJECTED sempre entra; rejectionReason tem precedência sobre reason', () => {
    const r = buildPendencies(
      [
        st({ id: 'a', status: 'REJECTED', rejectionReason: 'R1', reason: 'R2', statusChangedAt: daysAgo(0) }),
        st({ id: 'b', status: 'REJECTED', reason: 'R2', statusChangedAt: daysAgo(0) }),
        st({ id: 'c', status: 'REJECTED', statusChangedAt: daysAgo(0) }),
      ],
      now,
    )
    // `days` vem de statusChangedAt (0), não de closedAt
    expect(r.every((p) => p.days === 0)).toBe(true)
    expect(r.map((p) => [p.statementId, p.reason])).toEqual([
      ['a', 'R1'],
      ['b', 'R2'],
      ['c', null],
    ])
  })

  it('ordena por dias desc e ignora APPROVED/PAID', () => {
    const r = buildPendencies(
      [
        st({ id: 'x', status: 'REJECTED', statusChangedAt: daysAgo(2), closedAt: daysAgo(40) }),
        st({ id: 'y', status: 'IN_REVIEW', statusChangedAt: daysAgo(20) }),
        st({ id: 'z', status: 'PENDING_ATTACHMENT', closedAt: daysAgo(10) }),
        st({ id: 'p', status: 'APPROVED', statusChangedAt: daysAgo(50), closedAt: daysAgo(50) }),
        st({ id: 'q', status: 'PAID', statusChangedAt: daysAgo(50), closedAt: daysAgo(50) }),
      ],
      now,
    )
    expect(r.map((p) => p.statementId)).toEqual(['y', 'z', 'x'])
    expect(r[0]).toMatchObject({ period: '2026-08', kind: 'IN_REVIEW', days: 20 })
    expect(r[2]).toMatchObject({ kind: 'REJECTED', days: 2 })
  })
})
