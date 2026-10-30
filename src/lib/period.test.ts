import { describe, expect, it } from 'vitest'
import {
  clampPeriod,
  currentPeriod,
  formatPeriodLabel,
  isPeriod,
  isPeriodWithin,
  latestStatementPeriod,
} from './period'

describe('period', () => {
  it('currentPeriod formata o mês com dois dígitos', () => {
    expect(currentPeriod(new Date(2026, 0, 15))).toBe('2026-01')
    expect(currentPeriod(new Date(2026, 9, 6))).toBe('2026-10')
  })

  it('latestStatementPeriod acompanha o mês UTC quando ele já virou', () => {
    // 31/10 22:00 em São Paulo (UTC-3) = 01/11 01:00 UTC: o extrato de
    // novembro já existe na API.
    expect(latestStatementPeriod(new Date('2026-11-01T01:00:00Z'))).toBe('2026-11')
    expect(latestStatementPeriod(new Date('2026-10-15T12:00:00Z'))).toBe('2026-10')
  })

  it('isPeriod só aceita AAAA-MM com mês válido', () => {
    expect(isPeriod('2026-08')).toBe(true)
    expect(isPeriod('2026-13')).toBe(false)
    expect(isPeriod('2026-8')).toBe(false)
    expect(isPeriod('agosto')).toBe(false)
    expect(isPeriod(undefined)).toBe(false)
  })

  it('isPeriodWithin respeita os dois limites, inclusive', () => {
    expect(isPeriodWithin('2025-01', '2025-01', '2026-10')).toBe(true)
    expect(isPeriodWithin('2026-10', '2025-01', '2026-10')).toBe(true)
    expect(isPeriodWithin('2024-12', '2025-01', '2026-10')).toBe(false)
    expect(isPeriodWithin('2026-11', '2025-01', '2026-10')).toBe(false)
    expect(isPeriodWithin('lixo', '2025-01', '2026-10')).toBe(false)
  })

  it('clampPeriod traz o valor para dentro do intervalo', () => {
    expect(clampPeriod('2026-12', '2025-01', '2026-10')).toBe('2026-10')
    expect(clampPeriod('2024-05', '2025-01', '2026-10')).toBe('2025-01')
    expect(clampPeriod('2026-03', '2025-01', '2026-10')).toBe('2026-03')
  })

  it('formatPeriodLabel escreve o mês por extenso', () => {
    expect(formatPeriodLabel('2026-08')).toBe('Agosto/2026')
    expect(formatPeriodLabel('x')).toBe('x')
  })
})
