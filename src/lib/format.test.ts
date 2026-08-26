import { describe, expect, it } from 'vitest'
import { formatCentsBRL, formatDate, formatDateTime } from './format'

describe('format', () => {
  it('formats an ISO date as pt-BR', () => {
    expect(formatDate('2026-08-25T12:00:00Z')).toBe('25/08/2026')
  })
  it('renders — for empty dates', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDateTime(undefined)).toBe('—')
  })
  it('formats a date-time with time', () => {
    expect(formatDateTime('2026-08-25T15:30:00-03:00')).toMatch(/^25\/08\/2026 - \d{2}:\d{2}$/)
  })
  it('formats cents as BRL and — for null', () => {
    // eslint-disable-next-line no-irregular-whitespace
    expect(formatCentsBRL(15000).replace(/[  ]/g, ' ')).toBe('R$ 150,00')
    expect(formatCentsBRL(null)).toBe('—')
  })
})
