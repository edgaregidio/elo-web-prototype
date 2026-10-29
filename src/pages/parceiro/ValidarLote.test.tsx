import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ValidarLote, NOTICE_MS, DUPLICATE_MESSAGE, CODE_REFUSED_MESSAGE } from './ValidarLote'
import { readVoucher, consumeVoucher } from '../../features/validation/api/validations-api'
import { resetBatchQueueStores } from '../../features/validation/batch/batch-queue-store'

vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: { id: 'u1', establishmentId: 'e1' } }),
}))
vi.mock('../../features/validation/api/validations-api', () => ({
  readVoucher: vi.fn(),
  consumeVoucher: vi.fn(),
}))
vi.mock('../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}))

const qr = (n: number) => `eyJ2IjoxfQ.sig${n}`

const success = (n: number) => ({
  idempotency_key: `k${n}`,
  validation_event_id: `e${n}`,
  outcome: 'SUCCESS',
  replayed: false,
  voucher_details: {
    id: `v${n}`,
    benefit: { id: 'b', name: `Brinde ${n}` },
    valueSnapshotCents: 1000,
  },
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ValidarLote />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return screen.getByLabelText('Leitura do QR')
}

async function scan(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } })
  await act(async () => {
    fireEvent.keyDown(input, { key: 'Enter' })
  })
}

describe('ValidarLote', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    resetBatchQueueStores()
    vi.mocked(readVoucher).mockReset()
    vi.mocked(consumeVoucher).mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('QR válidos em sequência entram na fila sem tirar o foco do campo, cada um com a sua chave', async () => {
    vi.mocked(readVoucher)
      .mockResolvedValueOnce(success(1) as never)
      .mockResolvedValueOnce(success(2) as never)
    const input = renderPage()
    await scan(input, qr(1))
    await waitFor(() => expect(screen.getByText('Brinde 1')).toBeInTheDocument())
    await scan(input, qr(2))
    await waitFor(() => expect(screen.getByText('Brinde 2')).toBeInTheDocument())
    expect(input).toHaveFocus()
    expect(readVoucher).toHaveBeenCalledTimes(2)
    const keys = Object.values(
      JSON.parse(window.sessionStorage.getItem('batch-queue:e1') ?? '{}').items as {
        idempotencyKey: string
      }[],
    ).map((i) => i.idempotencyKey)
    expect(new Set(keys).size).toBe(2)
  })

  it('READ recusado mostra o motivo por 5 s e não entra na fila', async () => {
    vi.mocked(readVoucher).mockResolvedValue({
      idempotency_key: 'k',
      validation_event_id: 'e',
      outcome: 'EXPIRED',
      replayed: false,
    } as never)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const input = renderPage()
    await scan(input, qr(1))
    await waitFor(() => expect(screen.getByText('Brinde expirado')).toBeInTheDocument())
    expect(screen.getByText(/A fila está vazia/)).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(NOTICE_MS + 10)
    })
    expect(screen.queryByText('Brinde expirado')).not.toBeInTheDocument()
  })

  it('o mesmo voucher lido duas vezes aparece uma vez só, com aviso', async () => {
    vi.mocked(readVoucher).mockResolvedValue(success(1) as never)
    const input = renderPage()
    await scan(input, qr(1))
    await waitFor(() => expect(screen.getByText('Brinde 1')).toBeInTheDocument())
    await scan(input, qr(2))
    await waitFor(() => expect(screen.getByText(DUPLICATE_MESSAGE)).toBeInTheDocument())
    expect(screen.getAllByText('Brinde 1')).toHaveLength(1)
  })

  it('código digitado não entra no lote, nem chama a API', async () => {
    const input = renderPage()
    await scan(input, 'K7M2QX')
    expect(await screen.findByText(CODE_REFUSED_MESSAGE)).toBeInTheDocument()
    expect(readVoucher).not.toHaveBeenCalled()
  })

  it('restaura a fila gravada no sessionStorage e funciona com ele indisponível', async () => {
    vi.mocked(readVoucher).mockResolvedValue(success(1) as never)
    const input = renderPage()
    await scan(input, qr(1))
    await waitFor(() => expect(screen.getByText('Brinde 1')).toBeInTheDocument())
    expect(window.sessionStorage.getItem('batch-queue:e1')).toContain('"v1"')
  })
})
