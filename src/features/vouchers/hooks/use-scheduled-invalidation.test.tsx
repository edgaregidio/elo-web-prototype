import { renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useScheduledInvalidation } from './use-scheduled-invalidation'

describe('useScheduledInvalidation', () => {
  let client: QueryClient
  let invalidate: ReturnType<typeof vi.spyOn>
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )

  beforeEach(() => {
    vi.useFakeTimers()
    client = new QueryClient({ defaultOptions: { queries: { staleTime: 0, gcTime: Infinity } } })
    invalidate = vi.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined)
  })
  afterEach(() => vi.useRealTimers())

  it('invalida a chave em cada atraso, e só nele', () => {
    const { result } = renderHook(() => useScheduledInvalidation('v-1'), { wrapper })
    result.current(['k'], [4000, 12000])
    vi.advanceTimersByTime(3999)
    expect(invalidate).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(invalidate).toHaveBeenCalledTimes(1)
    expect(invalidate).toHaveBeenLastCalledWith({ queryKey: ['k'] })
    vi.advanceTimersByTime(8000)
    expect(invalidate).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(60000)
    expect(invalidate).toHaveBeenCalledTimes(2)
  })

  it('desmontar cancela o que falta', () => {
    const { result, unmount } = renderHook(() => useScheduledInvalidation('v-1'), { wrapper })
    result.current(['k'], [4000, 12000])
    vi.advanceTimersByTime(4000)
    unmount()
    vi.advanceTimersByTime(60000)
    expect(invalidate).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('trocar o escopo (outro voucher) cancela o que falta', () => {
    const { result, rerender } = renderHook(({ scope }) => useScheduledInvalidation(scope), {
      wrapper,
      initialProps: { scope: 'v-1' },
    })
    result.current(['k'], [4000, 12000])
    rerender({ scope: 'v-2' })
    vi.advanceTimersByTime(60000)
    expect(invalidate).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('agendar de novo substitui o agendamento anterior (sem acumular timers)', () => {
    const { result } = renderHook(() => useScheduledInvalidation('v-1'), { wrapper })
    result.current(['k'], [4000, 12000])
    result.current(['k'], [4000, 12000])
    expect(vi.getTimerCount()).toBe(2)
    vi.advanceTimersByTime(60000)
    expect(invalidate).toHaveBeenCalledTimes(2)
  })

  it('agendar depois de desmontar (202 que chega com a página fechada) não cria timer', () => {
    const { result, unmount } = renderHook(() => useScheduledInvalidation('v-1'), { wrapper })
    const schedule = result.current
    unmount()
    schedule(['k'], [4000, 12000], 'v-1')
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(60000)
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('A→B: o 202 de A chegando já em B não agenda nada para A', () => {
    const { result, rerender } = renderHook(({ scope }) => useScheduledInvalidation(scope), {
      wrapper,
      initialProps: { scope: 'v-A' },
    })
    const scheduleFromA = result.current
    rerender({ scope: 'v-B' })
    scheduleFromA(['notifications', 'v-A'], [4000, 12000], 'v-A')
    expect(vi.getTimerCount()).toBe(0)
    // E o escopo atual continua agendando.
    result.current(['notifications', 'v-B'], [4000, 12000], 'v-B')
    expect(vi.getTimerCount()).toBe(2)
  })
})
