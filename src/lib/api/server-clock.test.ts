import { afterEach, describe, expect, it } from 'vitest'
import {
  recordServerDate,
  recordServerTime,
  resetServerClock,
  serverClockOffset,
} from './server-clock'

describe('server-clock', () => {
  afterEach(() => resetServerClock())

  it('começa desconhecido', () => {
    expect(serverClockOffset()).toBeNull()
  })

  it('registra a diferença a partir de um instante do servidor', () => {
    recordServerTime(10_000, 4_000)
    expect(serverClockOffset()).toBe(6_000)
  })

  it('lê o cabeçalho Date e ignora ausente ou inválido', () => {
    const receivedAt = Date.parse('2026-10-04T12:00:00Z')
    recordServerDate('Sun, 04 Oct 2026 14:00:00 GMT', receivedAt)
    expect(serverClockOffset()).toBe(2 * 3600_000)
    recordServerDate(null)
    recordServerDate('não é data')
    expect(serverClockOffset()).toBe(2 * 3600_000)
  })
})
