import { renderHook, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError, UnreadableResponseError } from '../../../lib/api/api-error'
import { resolveUserMessage } from '../../../lib/errors'
import { notify } from '../../../components/@core/CustomToast'
import { PARTNER_TODAY_QUERY_KEY } from '../../partner/query-keys'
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

  it('invalida "Hoje" quando o POST responde, sem esperar o Concluir', async () => {
    const store = fill(1)
    vi.mocked(consumeBatch).mockResolvedValue([ok(1)] as never)
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const { result } = renderHook(() => useConsumeBatch(store), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    })
    await act(async () => {
      await result.current.mutateAsync([...store.getSnapshot()])
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: PARTNER_TODAY_QUERY_KEY })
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
    [413, 'O pedido de baixa é grande demais'],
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

  describe('incerteza (PP-745)', () => {
    const http = (status: number) =>
      new ApiError({
        status,
        op: 'validation.consume',
        userMessage: resolveUserMessage({ op: 'validation.consume', status }),
        technicalMessage: 'HTTP raw',
      })

    it.each([
      ['queda de rede', new NetworkError({ message: 'x', userMessage: 'Sem conexão.' })],
      ['500', http(500)],
      ['502', http(502)],
      [
        'resposta ilegível',
        new UnreadableResponseError({ message: 'x', userMessage: 'Ilegível', status: 200 }),
      ],
    ])(
      '%s marca todos os enviados como incertos, sem trocar chave nem occurred_at',
      async (_n, error) => {
        const store = fill(3)
        const keys = store.getSnapshot().map((i) => i.idempotencyKey)
        vi.mocked(consumeBatch).mockRejectedValue(error)
        const { result } = renderHook(() => useConsumeBatch(store), { wrapper })
        await act(async () => {
          await result.current.mutateAsync([...store.getSnapshot()]).catch(() => {})
        })
        expect(store.getSnapshot().map((i) => i.status)).toEqual([
          'uncertain',
          'uncertain',
          'uncertain',
        ])
        expect(store.getSnapshot().map((i) => i.idempotencyKey)).toEqual(keys)
        expect(store.getSnapshot().every((i) => i.occurredAt)).toBe(true)
      },
    )

    it.each([[429], [403], [400], [413]])('%i não marca incerteza', async (status) => {
      const store = fill(2)
      vi.mocked(consumeBatch).mockRejectedValue(http(status))
      const { result } = renderHook(() => useConsumeBatch(store), { wrapper })
      await act(async () => {
        await result.current.mutateAsync([...store.getSnapshot()]).catch(() => {})
      })
      expect(store.getSnapshot().map((i) => i.status)).toEqual(['queued', 'queued'])
    })

    it('409 IDEMPOTENCY_KEY_CONFLICT não marca incerteza e cada item volta com chave nova', async () => {
      const store = fill(2)
      const keys = store.getSnapshot().map((i) => i.idempotencyKey)
      vi.mocked(consumeBatch).mockRejectedValue(
        new ApiError({
          status: 409,
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          op: 'validation.consume',
          userMessage: 'x',
        }),
      )
      const { result } = renderHook(() => useConsumeBatch(store), { wrapper })
      await act(async () => {
        await result.current.mutateAsync([...store.getSnapshot()]).catch(() => {})
      })
      expect(store.getSnapshot().map((i) => i.status)).toEqual(['queued', 'queued'])
      const renewed = store.getSnapshot().map((i) => i.idempotencyKey)
      renewed.forEach((key, index) => expect(key).not.toBe(keys[index]))
      expect(new Set(renewed).size).toBe(2)
      expect(store.getSnapshot().every((i) => i.occurredAt === undefined)).toBe(true)
    })

    it('409 IDEMPOTENCY_KEY_CONFLICT mantém a chave de quem já estava uncertain e renova só a de quem nunca foi enviado', async () => {
      const store = fill(2)
      store.markUncertain(['v1'])
      const [first, second] = store.getSnapshot()
      vi.mocked(consumeBatch).mockRejectedValue(
        new ApiError({
          status: 409,
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          op: 'validation.consume',
          userMessage: 'x',
        }),
      )
      const { result } = renderHook(() => useConsumeBatch(store), { wrapper })
      await act(async () => {
        await result.current.mutateAsync([...store.getSnapshot()]).catch(() => {})
      })
      const [after1, after2] = store.getSnapshot()
      // Já enviado antes: pode estar gravado, então segue `uncertain` com a mesma chave.
      expect(after1.status).toBe('uncertain')
      expect(after1.idempotencyKey).toBe(first.idempotencyKey)
      // Nunca enviado: o 409 prova que nada foi gravado, chave nova.
      expect(after2.status).toBe('queued')
      expect(after2.idempotencyKey).not.toBe(second.idempotencyKey)
    })

    it('reenvio após a queda usa as mesmas chaves e o occurred_at original; replayed parcial', async () => {
      const store = fill(2)
      const keys = store.getSnapshot().map((i) => i.idempotencyKey)
      vi.mocked(consumeBatch).mockRejectedValueOnce(
        new NetworkError({ message: 'x', userMessage: 'Sem conexão.' }),
      )
      const { result } = renderHook(() => useConsumeBatch(store), { wrapper })
      await act(async () => {
        await result.current.mutateAsync([...store.getSnapshot()]).catch(() => {})
      })
      const first = vi.mocked(consumeBatch).mock.calls[0][0]
      vi.mocked(consumeBatch).mockResolvedValueOnce([ok(1, true), ok(2, false)] as never)
      await act(async () => {
        await result.current.mutateAsync(
          store.getSnapshot().filter((i) => i.status === 'uncertain'),
        )
      })
      const second = vi.mocked(consumeBatch).mock.calls[1][0]
      expect(second.map((e) => e.idempotency_key)).toEqual(keys)
      expect(second.map((e) => e.occurred_at)).toEqual(first.map((e) => e.occurred_at))
      expect(store.getSnapshot().map((i) => i.result?.replayed)).toEqual([true, false])
      expect(store.getSnapshot().every((i) => i.status === 'done')).toBe(true)
      expect(store.getSnapshot().map((i) => i.idempotencyKey)).toEqual(keys)
    })
  })
})
