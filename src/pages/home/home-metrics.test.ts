import { describe, expect, it } from 'vitest'
import {
  beforeNow,
  countPastCutoff,
  formatCount,
  olderThanDays,
  withinNextDays,
} from './home-metrics'

const NOW = Date.parse('2026-10-28T12:00:00Z')

describe('countPastCutoff', () => {
  it('conta só os mais antigos que N dias (extratos parados)', () => {
    const items = [
      { at: '2026-10-01T00:00:00Z' },
      { at: '2026-10-20T00:00:00Z' },
      { at: '2026-10-27T00:00:00Z' },
    ]
    const result = countPastCutoff(items, 3, (i) => i.at, olderThanDays(NOW, 7))
    expect(result).toEqual({ count: 2, atLeast: false })
    expect(formatCount(result)).toBe('2')
  })

  it('página cheia e todos passam: é piso, "N+"', () => {
    const items = [{ at: '2026-01-01T00:00:00Z' }, { at: '2026-01-02T00:00:00Z' }]
    const result = countPastCutoff(items, 500, (i) => i.at, olderThanDays(NOW, 7))
    expect(formatCount(result)).toBe('2+')
  })

  it('vencidos no começo da página não escondem os que vencem logo depois', () => {
    const items = [
      { at: '2026-10-01T00:00:00Z' },
      { at: '2026-10-02T00:00:00Z' },
      { at: '2026-10-29T00:00:00Z' },
    ]
    const result = countPastCutoff(items, 90, (i) => i.at, withinNextDays(NOW, 7))
    expect(formatCount(result)).toBe('1+')
  })

  it('página inteira de vencidos sem status virado: "0+", nunca um 0 exato', () => {
    const items = [{ at: '2026-10-01T00:00:00Z' }, { at: '2026-10-02T00:00:00Z' }]
    const result = countPastCutoff(items, 90, (i) => i.at, withinNextDays(NOW, 7), beforeNow(NOW))
    expect(formatCount(result)).toBe('0+')
  })

  it('a vencer: entre agora e agora + N dias', () => {
    const items = [
      { at: '2026-10-27T00:00:00Z' },
      { at: '2026-10-30T00:00:00Z' },
      { at: '2026-11-10T00:00:00Z' },
    ]
    expect(countPastCutoff(items, 3, (i) => i.at, withinNextDays(NOW, 7)).count).toBe(1)
  })
})
