import { renderHook, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../lib/api/api-error'
import { resolveUserMessage } from '../../../lib/errors'
import { notify } from '../../../components/@core/CustomToast'
import { consumeBatch } from '../api/validations-api'
import { BATCH_LIMIT, createBatchQueueStore } from './batch-queue-store'
import { BatchTooLargeError, useConsumeBatch } from './use-consume-batch'

vi.mock('../api/validations-api', () => ({ consumeBatch: vi.fn() }))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}))

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
  >
    {children}
  </QueryClientProvider>
)

function fill(n: number) {
  const store = createBatchQueueStore({ userId: 'u', establishmentId: 'e' })
  for (let i = 1; i <= n; i++) {
    store.add({
      voucher: { id: `v${i}`, valueSnapshotCents: 100 } as never,
      scan: { method: 'QR', qr_payload: `qr${i}` },
    })
  }
  return store
}

const ok = (i: number, replayed = false) => ({
  idempotency_key: `r${i}`,
  validation_event_id: `e${i}`,
  outcome: 'SUCCESS' as const,
  replayed,
})

describe('useConsumeBatch', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    vi.mocked(consumeBatch).mockReset()
    vi.mocked(notify.error).mockReset()
  })

  it('envia um único POST com n eventos, as chaves da fila, e aplica a resposta por posição', async () => {
    const store = fill(3)
    const keys = store.getSnapshot().map((i) => i.idempotencyKey)
    vi.mocked(consumeBatch).mockResolvedValue([
      ok(1),
      { ...ok(2), outcome: 'ALREADY_CONSUMED' },
      ok(3, true),
    ] as never)
    const { result } = renderHook(() => useConsumeBatch(store), { wrapper })
    await act(async () => {
      await result.current.mutateAsync([...store.getSnapshot()])
    })
    expect(consumeBatch).toHaveBeenCalledTimes(1)
    const events = vi.mocked(consumeBatch).mock.calls[0][0]
    expect(events.map((e) => e.idempotency_key)).toEqual(keys)
    expect(events.map((e) => (e as { qr_payload: string }).qr_payload)).toEqual([
      'qr1',
      'qr2',
      'qr3',
    ])
    const after = store.getSnapshot()
    expect(after.map((i) => i.result?.outcome)).toEqual(['SUCCESS', 'ALREADY_CONSUMED', 'SUCCESS'])
    expect(after[2].result?.replayed).toBe(true)
    expect(after.every((i) => i.status === 'done')).toBe(true)
    // Nenhuma chave nova na confirmação.
    expect(after.map((i) => i.idempotencyKey)).toEqual(keys)
  })

  it('fixa o occurred_at no primeiro envio', async () => {
    const store = fill(1)
    vi.mocked(consumeBatch).mockResolvedValue([ok(1)] as never)
    const { result } = renderHook(() => useConsumeBatch(store), { wrapper })
    await act(async () => {
      await result.current.mutateAsync([...store.getSnapshot()])
    })
    expect(vi.mocked(consumeBatch).mock.calls[0][0][0].occurred_at).toBe(
      store.getSnapshot()[0].occurredAt,
    )
  })

  it('resposta mais curta que o lote deixa o item sem resposta como incerto', async () => {
    const store = fill(2)
    vi.mocked(consumeBatch).mockResolvedValue([ok(1)] as never)
    const { result } = renderHook(() => useConsumeBatch(store), { wrapper })
    await act(async () => {
      await result.current.mutateAsync([...store.getSnapshot()])
    })
    expect(store.getSnapshot().map((i) => i.status)).toEqual(['done', 'uncertain'])
  })

  it('recusa localmente mais de 100 itens, sem chamar a API', async () => {
    const store = fill(BATCH_LIMIT)
    const { result } = renderHook(() => useConsumeBatch(store), { wrapper })
    const items = [...store.getSnapshot(), { ...store.getSnapshot()[0], id: 'extra' }]
    await act(async () => {
      await expect(result.current.mutateAsync(items)).rejects.toBeInstanceOf(BatchTooLargeError)
    })
    expect(consumeBatch).not.toHaveBeenCalled()
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
  })

  it.each([
    [413, 'O lote passou de 100 vouchers'],
    [429, 'Muitas baixas em sequência'],
  ])(
    '%i mostra o texto do dicionário, sem texto técnico, e devolve os itens à fila',
    async (status, text) => {
      const store = fill(2)
      const error = new ApiError({
        status,
        op: 'validation.consume',
        userMessage: resolveUserMessage({ op: 'validation.consume', status }),
        technicalMessage: 'HTTP raw',
      })
      vi.mocked(consumeBatch).mockRejectedValue(error)
      const { result } = renderHook(() => useConsumeBatch(store), { wrapper })
      await act(async () => {
        await result.current.mutateAsync([...store.getSnapshot()]).catch(() => {})
      })
      expect(error.userMessage).toContain(text)
      await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
      expect(JSON.stringify(vi.mocked(notify.error).mock.calls)).not.toMatch(
        /HTTP raw|status \d{3}/,
      )
      expect(store.getSnapshot().map((i) => i.status)).toEqual(['queued', 'queued'])
    },
  )
})
