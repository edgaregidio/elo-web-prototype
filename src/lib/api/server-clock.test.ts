import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  recordServerDate,
  recordServerTime,
  resetServerClock,
  serverClockOffset,
  useServerClockOffset,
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

  it('lê o cabeçalho Date (meio do segundo truncado) e ignora ausente ou inválido', () => {
    const receivedAt = Date.parse('2026-10-04T12:00:00Z')
    recordServerDate('Sun, 04 Oct 2026 14:00:00 GMT', receivedAt)
    expect(serverClockOffset()).toBe(2 * 3600_000 + 500)
    recordServerDate(null)
    recordServerDate('não é data')
    expect(serverClockOffset()).toBe(2 * 3600_000 + 500)
  })

  it('o hook re-renderiza quando o offset passa a ser conhecido', () => {
    const { result } = renderHook(() => useServerClockOffset())
    expect(result.current).toBeNull()
    act(() => recordServerTime(10_000, 4_000))
    expect(result.current).toBe(6_000)
  })

  it('mudança abaixo do limiar de 1 s não troca o valor (snapshot e notificação coerentes)', () => {
    recordServerTime(10_000, 4_000)
    recordServerTime(10_400, 4_000)
    expect(serverClockOffset()).toBe(6_000)
    recordServerTime(11_500, 4_000)
    expect(serverClockOffset()).toBe(7_500)
  })
})
