import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../../../lib/api/api-error'
import { useOptionalSection } from './use-optional-section'

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

describe('useOptionalSection', () => {
  it('403 vira hidden', async () => {
    const { result } = renderHook(
      () =>
        useOptionalSection(['a'], () =>
          Promise.reject(new ApiError({ message: 'x', status: 403 })),
        ),
      { wrapper },
    )
    await waitFor(() => expect(result.current.status).toBe('hidden'))
  })
  it('404 vira hidden (o voucher saiu do escopo do perfil)', async () => {
    const { result } = renderHook(
      () =>
        useOptionalSection(['a404'], () =>
          Promise.reject(new ApiError({ message: 'x', status: 404 })),
        ),
      { wrapper },
    )
    await waitFor(() => expect(result.current.status).toBe('hidden'))
  })
  it('outros erros viram error', async () => {
    const { result } = renderHook(
      () =>
        useOptionalSection(['b'], () =>
          Promise.reject(new ApiError({ message: 'x', status: 500 })),
        ),
      { wrapper },
    )
    await waitFor(() => expect(result.current.status).toBe('error'))
  })
  it('sucesso vira ready com data', async () => {
    const { result } = renderHook(() => useOptionalSection(['c'], () => Promise.resolve(42)), {
      wrapper,
    })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.data).toBe(42)
  })
})
