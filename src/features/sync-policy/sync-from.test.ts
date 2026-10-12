import { describe, expect, it } from 'vitest'
import {
  formatSyncFrom,
  fromSyncFromInstant,
  isOfferableSyncFrom,
  toSyncFromInstant,
  todayInSaoPaulo,
} from './sync-from'

describe('sync-from (PP-345)', () => {
  it('a data vira a meia-noite em São Paulo', () => {
    expect(toSyncFromInstant('2026-10-08')).toBe('2026-10-08T03:00:00.000Z')
    expect(toSyncFromInstant('2026-01-01')).toBe('2026-01-01T03:00:00.000Z')
  })

  it('perto da meia-noite UTC, hoje é o dia de São Paulo', () => {
    // 23:30 em SP = 02:30Z do dia seguinte.
    expect(todayInSaoPaulo(new Date('2026-10-09T02:30:00Z'))).toBe('2026-10-08')
    expect(todayInSaoPaulo(new Date('2026-10-09T03:00:00Z'))).toBe('2026-10-09')
  })

  it('oferece hoje e o passado; nunca amanhã', () => {
    const now = new Date('2026-10-08T15:00:00Z')
    expect(isOfferableSyncFrom('2026-10-08', now)).toBe(true)
    expect(isOfferableSyncFrom('2026-01-01', now)).toBe(true)
    expect(isOfferableSyncFrom('2026-10-09', now)).toBe(false)
    expect(isOfferableSyncFrom('', now)).toBe(false)
    expect(isOfferableSyncFrom('08/10/2026', now)).toBe(false)
  })

  it('a meia-noite de hoje nunca é depois do instante atual', () => {
    const now = new Date('2026-10-08T03:00:01Z')
    expect(Date.parse(toSyncFromInstant(todayInSaoPaulo(now)))).toBeLessThanOrEqual(now.getTime())
  })

  it('lê um valor da API e marca o que não é meia-noite em SP', () => {
    expect(fromSyncFromInstant('2026-10-08T03:00:00.000Z')).toEqual({
      date: '2026-10-08',
      nonMidnight: false,
    })
    expect(fromSyncFromInstant('2026-05-29T15:42:00Z')).toEqual({
      date: '2026-05-29',
      nonMidnight: true,
    })
    // Meia-noite UTC é 21h do dia ANTERIOR em SP.
    expect(fromSyncFromInstant('2026-01-01T00:00:00.000Z')).toEqual({
      date: '2025-12-31',
      nonMidnight: true,
    })
  })

  it('formata em dd/mm/aaaa no dia de São Paulo', () => {
    expect(formatSyncFrom('2026-10-08T03:00:00.000Z')).toBe('08/10/2026')
  })
})
