import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { queryKeys } from '../../lib/query/query-keys'
import { AUDIT_CONSUMER_LAG_MS, invalidateAuditSoon } from './invalidate-audit'

afterEach(() => {
  vi.useRealTimers()
})

describe('invalidateAuditSoon', () => {
  it('relê agora e de novo depois do atraso do consumidor da fila', () => {
    vi.useFakeTimers()
    const queryClient = new QueryClient()
    const spy = vi.spyOn(queryClient, 'invalidateQueries')

    invalidateAuditSoon(queryClient)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenLastCalledWith({ queryKey: queryKeys.audit.all })

    vi.advanceTimersByTime(AUDIT_CONSUMER_LAG_MS - 1)
    expect(spy).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(spy).toHaveBeenCalledTimes(2)
    expect(spy).toHaveBeenLastCalledWith({ queryKey: queryKeys.audit.all })
  })
})
