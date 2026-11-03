import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { consumeVoucher } from '../api/validations-api'
import { getVoucher } from '../../vouchers/api/vouchers-api'
import { ApiError, NetworkError } from '../../../lib/api/api-error'
import { API_CODE_MESSAGES, resolveUserMessage } from '../../../lib/errors'
import { notify } from '../../../components/@core/CustomToast'
import { useConsumeVoucher } from './use-consume-voucher'

// Sem sessão no teste, um 403 contaria como "fim de sessão" (`isRefreshRefusal`); aqui a sessão está de pé.
vi.mock('../../../lib/api/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/api/api-client')>()),
  isSessionEndError: () => false,
}))
vi.mock('../api/validations-api', () => ({ consumeVoucher: vi.fn() }))
vi.mock('../../vouchers/api/vouchers-api', () => ({ getVoucher: vi.fn() }))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}))

const scan = { method: 'QR', qr_payload: 'eyJ2IjoxfQ.c2ln' } as const
const previewed = { id: 'v1', code: 'K7M2QX', status: 'ACTIVE', consumedAt: null } as never
const ok = (extra = {}) =>
  ({
    outcome: 'SUCCESS',
    replayed: false,
    voucher: { id: 'v1', status: 'CONSUMED' },
    ...extra,
  }) as never

function setup() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(() => useConsumeVoucher(scan, previewed), { wrapper })
}

const keyOf = (call: number) => vi.mocked(consumeVoucher).mock.calls[call][0].idempotency_key
const occurredAtOf = (call: number) => vi.mocked(consumeVoucher).mock.calls[call][0].occurred_at

describe('useConsumeVoucher', () => {
  beforeEach(() => {
    vi.mocked(consumeVoucher).mockReset()
    vi.mocked(getVoucher).mockReset()
    vi.mocked(notify.error).mockReset()
  })

  it('envia um CONSUME com a chave da conferência e completa com GET /vouchers/:id', async () => {
    vi.mocked(consumeVoucher).mockResolvedValue(ok())
    vi.mocked(getVoucher).mockResolvedValue({ id: 'v1', status: 'CONSUMED' } as never)
    const { result } = setup()
    const key = result.current.idempotencyKey()
    let r
    await act(async () => {
      r = await result.current.mutateAsync()
    })
    expect(consumeVoucher).toHaveBeenCalledTimes(1)
    expect(keyOf(0)).toBe(key)
    expect(vi.mocked(consumeVoucher).mock.calls[0][0]).toMatchObject(scan)
    expect(getVoucher).toHaveBeenCalledWith('v1')
    expect(r).toMatchObject({ outcome: 'SUCCESS', voucher_details: { status: 'CONSUMED' } })
  })

  it('se o GET falha, segue com os dados da leitura (a baixa já ocorreu)', async () => {
    vi.mocked(consumeVoucher).mockResolvedValue(ok())
    vi.mocked(getVoucher).mockRejectedValue(new Error('x'))
    const { result } = setup()
    let r: { voucher_details?: { status: string; consumedAt?: string | null; code?: string } } | undefined
    await act(async () => {
      r = (await result.current.mutateAsync()) as never
    })
    expect(r?.voucher_details).toMatchObject({ code: 'K7M2QX', status: 'CONSUMED' })
    expect(r?.voucher_details?.consumedAt).toBeTruthy()
  })

  it('replayed: true é sucesso e não inventa data de uso', async () => {
    vi.mocked(consumeVoucher).mockResolvedValue(ok({ replayed: true }))
    vi.mocked(getVoucher).mockRejectedValue(new Error('x'))
    const { result } = setup()
    let r: { outcome: string; voucher_details?: { consumedAt?: string | null } } | undefined
    await act(async () => {
      r = (await result.current.mutateAsync()) as never
    })
    expect(r?.outcome).toBe('SUCCESS')
    expect(r?.voucher_details?.consumedAt).toBeNull()
  })

  it('rede cai: avisa da incerteza e a segunda confirmação reaproveita a chave', async () => {
    vi.mocked(consumeVoucher).mockRejectedValueOnce(new NetworkError({ message: 'down' } as never))
    vi.mocked(consumeVoucher).mockResolvedValueOnce(ok({ replayed: true }))
    vi.mocked(getVoucher).mockResolvedValue({ id: 'v1', status: 'CONSUMED' } as never)
    const { result } = setup()
    await act(async () => {
      await result.current.mutateAsync().catch(() => {})
    })
    await waitFor(() => expect(result.current.maybeRecorded).toBe(true))
    await act(async () => {
      await result.current.mutateAsync()
    })
    expect(keyOf(1)).toBe(keyOf(0))
    // Mesma chave, mesmo corpo: senão a API vê payload diferente e responde 409.
    expect(occurredAtOf(1)).toBe(occurredAtOf(0))
    await waitFor(() => expect(result.current.maybeRecorded).toBe(false))
  })

  it('409 IDEMPOTENCY_KEY_CONFLICT: chave nova e sem incerteza', async () => {
    vi.mocked(consumeVoucher)
      .mockRejectedValueOnce(new NetworkError({ message: 'down' } as never))
      .mockRejectedValueOnce(
        new ApiError({
          message: 'x',
          status: 409,
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          op: 'validation.consume',
          userMessage: resolveUserMessage({
            op: 'validation.consume',
            status: 409,
            code: 'IDEMPOTENCY_KEY_CONFLICT',
          }),
        }),
      )
      .mockResolvedValueOnce(ok())
    vi.mocked(getVoucher).mockResolvedValue({ id: 'v1', status: 'CONSUMED' } as never)
    const { result } = setup()
    await act(async () => {
      await result.current.mutateAsync().catch(() => {})
    })
    await waitFor(() => expect(result.current.maybeRecorded).toBe(true))
    await act(async () => {
      await result.current.mutateAsync().catch(() => {})
    })
    await waitFor(() => expect(result.current.maybeRecorded).toBe(false))
    expect(keyOf(1)).toBe(keyOf(0))
    expect(result.current.idempotencyKey()).not.toBe(keyOf(0))
    expect(notify.error).toHaveBeenCalledTimes(1)
    expect(vi.mocked(notify.error).mock.calls[0][1]).toBe(API_CODE_MESSAGES.IDEMPOTENCY_KEY_CONFLICT)
    await act(async () => {
      await result.current.mutateAsync()
    })
    expect(keyOf(2)).not.toBe(keyOf(0))
  })

  it('403 CODE_CONSUME_FORBIDDEN: toast com o texto do dicionário, sem incerteza', async () => {
    const code = 'CODE_CONSUME_FORBIDDEN'
    // O texto do código vem do PR #193; sem ele na base o dicionário cai na mensagem da operação.
    const expected = resolveUserMessage({ op: 'validation.consume', status: 403, code })
    vi.mocked(consumeVoucher).mockRejectedValue(
      new ApiError({ message: 'raw', status: 403, code, op: 'validation.consume', userMessage: expected }),
    )
    const { result } = setup()
    await act(async () => {
      await result.current.mutateAsync().catch(() => {})
    })
    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    expect(vi.mocked(notify.error).mock.calls[0][1]).toBe(expected)
    expect(expected).not.toContain('raw')
    expect(result.current.maybeRecorded).toBe(false)
  })
})
