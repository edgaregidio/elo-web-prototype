import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePageNowMs } from './use-page-now-ms'
import type { User } from './types/user.types'

const NOW = new Date('2026-10-08T12:00:00.000Z').getTime()
const MINUTE = 60 * 1000

const aUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'u-1',
    login: 'user@example.com',
    mustChangePassword: false,
    temporaryPasswordExpiresAt: null,
    temporaryPasswordExpiresInSeconds: null,
    ...overrides,
  }) as User

/** Uma temporária com `seconds` restantes no instante da resposta. */
const temporary = (id: string, seconds: number) =>
  aUser({
    id,
    mustChangePassword: true,
    temporaryPasswordExpiresAt: '2000-01-01T00:00:00.000Z',
    temporaryPasswordExpiresInSeconds: seconds,
  })

/**
 * Fora de qualquer função de render: o `renderHook` reinvoca a callback a
 * cada render, e um array literal `[]` ali dentro criaria uma referência
 * nova em cada chamada — o que invalidaria o `useMemo` do store a cada vez
 * que o próprio `onChange` disparasse um re-render, reiniciando o cache.
 */
const NO_USERS: User[] = []

describe('usePageNowMs (revisão da PR #119, achado 1)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  it('Date.now() local, sem acertar pelo relógio do servidor (PP-243)', async () => {
    let hook!: ReturnType<typeof renderHook<number | null, unknown>>
    await act(async () => {
      hook = renderHook(() => usePageNowMs(NO_USERS, NOW))
    })
    expect(hook.result.current).toBe(NOW)
  })

  it('recalcula sozinho, sem novo render, quando o prazo mais próximo vence — e só então', async () => {
    // A resposta chegou 2 minutos atrás: os prazos contam de lá, não de agora.
    const receivedAt = NOW - 2 * MINUTE
    const users = [temporary('u-1', 12 * 60), temporary('u-2', 32 * 60)]
    let hook!: ReturnType<typeof renderHook<number | null, unknown>>
    await act(async () => {
      hook = renderHook(() => usePageNowMs(users, receivedAt))
    })
    const before = hook.result.current
    expect(before).toBe(NOW)

    await act(async () => vi.advanceTimersByTime(10 * MINUTE - 1))
    expect(hook.result.current).toBe(before)

    // O prazo do primeiro usuário (não do segundo): um timer só, pro
    // PRÓXIMO vencimento, não um por linha.
    await act(async () => vi.advanceTimersByTime(2))
    expect(hook.result.current).toBe(NOW + 10 * MINUTE + 1)

    // Reagendou pro prazo do segundo usuário, não parou no primeiro.
    const afterFirst = hook.result.current
    await act(async () => vi.advanceTimersByTime(20 * MINUTE - 2))
    expect(hook.result.current).toBe(afterFirst)
    await act(async () => vi.advanceTimersByTime(2))
    expect(hook.result.current).toBe(NOW + 30 * MINUTE + 1)
  })

  it('nenhum timer agendado quando não há prazo futuro entre os usuários da página', async () => {
    const users = [
      aUser({ mustChangePassword: true }),
      temporary('u-2', 0),
      // Prazo já passou: 1 minuto restante numa resposta de 5 minutos atrás.
      temporary('u-3', 60),
    ]
    let hook!: ReturnType<typeof renderHook<number | null, unknown>>
    await act(async () => {
      hook = renderHook(() => usePageNowMs(users, NOW - 5 * MINUTE))
    })
    const before = hook.result.current
    expect(before).toBe(NOW)
    expect(vi.getTimerCount()).toBe(0)
    await act(async () => vi.advanceTimersByTime(60 * MINUTE))
    expect(hook.result.current).toBe(before)
  })
})
