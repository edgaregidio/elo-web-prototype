import { describe, expect, it } from 'vitest'
import { formatCentsBRL, formatDate, formatDateTime, formatRelative } from './format'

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

describe('formatRelative (PP-91)', () => {
  const now = new Date('2026-10-14T12:00:00.000Z')

  it('menos de um minuto é "agora" — inclusive um instante no futuro (relógio adiantado)', () => {
    expect(formatRelative('2026-10-14T11:59:30.000Z', now)).toBe('agora')
    expect(formatRelative('2026-10-14T12:00:10.000Z', now)).toBe('agora')
  })
  it('minutos e horas', () => {
    expect(formatRelative('2026-10-14T11:55:00.000Z', now)).toBe('há 5 min')
    expect(formatRelative('2026-10-14T10:00:00.000Z', now)).toBe('há 2 h')
    expect(formatRelative('2026-10-13T12:30:00.000Z', now)).toBe('há 23 h')
  })
  it('um dia é "ontem"; até seis dias conta os dias', () => {
    expect(formatRelative('2026-10-13T11:00:00.000Z', now)).toBe('ontem')
    expect(formatRelative('2026-10-11T12:00:00.000Z', now)).toBe('há 3 dias')
    expect(formatRelative('2026-10-08T00:00:00.000Z', now)).toBe('há 6 dias')
  })
  it('a partir de sete dias mostra a data curta', () => {
    expect(formatRelative('2026-10-07T12:00:00.000Z', now)).toBe('07/10/2026')
    expect(formatRelative('2026-01-02T12:00:00.000Z', now)).toBe('02/01/2026')
  })
  it('data vazia ou inválida cai no travessão', () => {
    expect(formatRelative(null, now)).toBe('—')
    expect(formatRelative('não é data', now)).toBe('—')
  })
})
