import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useCheckVoucherByCode } from './use-check-voucher-by-code'
import { notify } from '../../../components/@core/CustomToast'
import { apiRequest } from '../../../lib/api/api-client'

vi.mock('../../../lib/api/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/api/api-client')>()),
  apiRequest: vi.fn(),
}))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}))

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

describe('useCheckVoucherByCode', () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockReset()
    vi.mocked(notify.error).mockReset()
  })

  it('POST /validations READ com method CODE, key nova por consulta e offline false', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ outcome: 'SUCCESS' })
    const { result } = renderHook(() => useCheckVoucherByCode(), { wrapper })
    await result.current.mutateAsync('K7M2QX')
    await result.current.mutateAsync('K7M2QX')
    const [path, options] = vi.mocked(apiRequest).mock.calls[0]
    expect(path).toBe('/validations')
    expect(options).toMatchObject({
      method: 'POST',
      op: 'validation.read',
      body: { action: 'READ', method: 'CODE', code: 'K7M2QX', offline: false },
    })
    const keys = vi.mocked(apiRequest).mock.calls.map(
      ([, o]) => (o as { body: { idempotency_key: string } }).body.idempotency_key,
    )
    expect(new Set(keys).size).toBe(2)
    expect(JSON.stringify(vi.mocked(apiRequest).mock.calls)).not.toContain('CONSUME')
  })

  it('falha da API vira um toast só', async () => {
    vi.mocked(apiRequest).mockRejectedValue(new Error('boom'))
    const { result } = renderHook(() => useCheckVoucherByCode(), { wrapper })
    result.current.mutate('K7M2QX')
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(notify.error).toHaveBeenCalledTimes(1)
  })
})
