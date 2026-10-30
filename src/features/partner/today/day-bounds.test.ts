import { describe, expect, it } from 'vitest'
import { formatDateTimeSaoPaulo, formatTimeSaoPaulo, saoPauloDay, todayBounds } from './day-bounds'

describe('day-bounds', () => {
  it('o dia vai de 00:00 a 00:00 do dia seguinte em São Paulo (UTC-3), não no fuso do navegador', () => {
    // 02:30 UTC de 29/10 ainda é 28/10 23:30 em São Paulo.
    const now = new Date('2026-10-29T02:30:00.000Z')
    expect(saoPauloDay(now)).toBe('2026-10-28')
    expect(todayBounds(now)).toEqual({
      from: '2026-10-28T03:00:00.000Z',
      to: '2026-10-29T03:00:00.000Z',
    })
  })

  it('logo depois da meia-noite local já é o dia novo', () => {
    const now = new Date('2026-10-29T03:00:00.000Z')
    expect(saoPauloDay(now)).toBe('2026-10-29')
    expect(todayBounds(now).from).toBe('2026-10-29T03:00:00.000Z')
  })

  it('virada de mês', () => {
    expect(todayBounds(new Date('2026-10-31T15:00:00.000Z'))).toEqual({
      from: '2026-10-31T03:00:00.000Z',
      to: '2026-11-01T03:00:00.000Z',
    })
  })

  it('formata HH:mm em São Paulo e tolera ausente/inválido', () => {
    expect(formatTimeSaoPaulo('2026-10-28T15:07:00.000Z')).toBe('12:07')
    expect(formatTimeSaoPaulo(null)).toBe('—')
    // 02:30Z ainda é o dia anterior em São Paulo, qualquer que seja o fuso do aparelho.
    expect(formatDateTimeSaoPaulo('2026-10-29T02:30:00.000Z')).toBe('28/10/2026 - 23:30')
    expect(formatDateTimeSaoPaulo(undefined)).toBe('—')
    expect(formatTimeSaoPaulo('lixo')).toBe('—')
  })
})
