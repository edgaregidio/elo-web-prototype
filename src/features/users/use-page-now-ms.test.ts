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
    ...overrides,
  }) as User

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

  it('null enquanto o relógio do servidor é desconhecido', () => {
    const { result } = renderHook(() => usePageNowMs(null, NO_USERS))
    expect(result.current).toBeNull()
  })

  it('Date.now() + offset quando o relógio é conhecido', async () => {
    let hook!: ReturnType<typeof renderHook<number | null, unknown>>
    await act(async () => {
      hook = renderHook(() => usePageNowMs(5000, NO_USERS))
    })
    expect(hook.result.current).toBe(NOW + 5000)
  })

  it('recalcula sozinho, sem novo render, quando a validade mais próxima vence — e só então', async () => {
    const users = [
      aUser({
        id: 'u-1',
        mustChangePassword: true,
        temporaryPasswordExpiresAt: new Date(NOW + 10 * MINUTE).toISOString(),
      }),
      aUser({
        id: 'u-2',
        mustChangePassword: true,
        temporaryPasswordExpiresAt: new Date(NOW + 30 * MINUTE).toISOString(),
      }),
    ]
    let hook!: ReturnType<typeof renderHook<number | null, unknown>>
    await act(async () => {
      hook = renderHook(() => usePageNowMs(0, users))
    })
    const before = hook.result.current
    expect(before).toBe(NOW)

    await act(async () => vi.advanceTimersByTime(10 * MINUTE - 1))
    expect(hook.result.current).toBe(before)

    // O vencimento do primeiro usuário (não do segundo): um timer só, pro
    // PRÓXIMO vencimento, não um por linha.
    await act(async () => vi.advanceTimersByTime(2))
    expect(hook.result.current).toBeGreaterThan(before!)
    expect(hook.result.current).toBe(NOW + 10 * MINUTE + 1)

    // Reagendou pro vencimento do segundo usuário, não parou no primeiro.
    const afterFirst = hook.result.current
    await act(async () => vi.advanceTimersByTime(20 * MINUTE - 2))
    expect(hook.result.current).toBe(afterFirst)
    await act(async () => vi.advanceTimersByTime(2))
    expect(hook.result.current).toBe(NOW + 30 * MINUTE + 1)
  })

  it('nenhum timer agendado quando não há validade futura entre os usuários da página', async () => {
    const users = [
      aUser({ mustChangePassword: true, temporaryPasswordExpiresAt: null }),
      aUser({
        mustChangePassword: true,
        temporaryPasswordExpiresAt: new Date(NOW - MINUTE).toISOString(),
      }),
    ]
    let hook!: ReturnType<typeof renderHook<number | null, unknown>>
    await act(async () => {
      hook = renderHook(() => usePageNowMs(0, users))
    })
    const before = hook.result.current
    expect(before).toBe(NOW)
    expect(vi.getTimerCount()).toBe(0)
    await act(async () => vi.advanceTimersByTime(60 * MINUTE))
    expect(hook.result.current).toBe(before)
  })
})
