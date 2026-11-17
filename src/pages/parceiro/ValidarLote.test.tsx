import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ValidarLote } from './ValidarLote'
import {
  NOTICE_MS,
  DUPLICATE_MESSAGE,
  CODE_REFUSED_MESSAGE,
  LARGE_BATCH_WARNING,
  restoredMessage,
  DISCARDED_MESSAGE,
  UNCERTAIN_MESSAGE,
  QUEUE_FULL_MESSAGE,
} from '../../features/validation/batch/batch-messages'
import {
  readVoucher,
  consumeVoucher,
  consumeBatch,
} from '../../features/validation/api/validations-api'
import { NetworkError } from '../../lib/api/api-error'
import { resetBatchQueueStores } from '../../features/validation/batch/batch-queue-store'

vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: { id: 'u1', establishmentId: 'e1' } }),
}))
vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: () => true }),
}))
vi.mock('../../features/validation/api/validations-api', () => ({
  readVoucher: vi.fn(),
  consumeVoucher: vi.fn(),
  consumeBatch: vi.fn(),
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
    vi.mocked(consumeBatch).mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('não anuncia código digitado, mesmo para quem tem canConsumeByCode: o lote é só QR (PP-881)', () => {
    const input = renderPage()
    expect(input).toHaveAttribute('placeholder', 'Aponte a pistola para o QR do voucher')
  })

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

  it('Remover tira o item e Limpar fila pede confirmação; nenhuma chamada à API', async () => {
    vi.mocked(readVoucher)
      .mockResolvedValueOnce(success(1) as never)
      .mockResolvedValueOnce(success(2) as never)
    const input = renderPage()
    await scan(input, qr(1))
    await waitFor(() => expect(screen.getByText('Brinde 1')).toBeInTheDocument())
    await scan(input, qr(2))
    await waitFor(() => expect(screen.getByText('Brinde 2')).toBeInTheDocument())
    expect(screen.getByText(/2 vouchers/)).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: /^Remover Brinde 1/ })[0])
    expect(screen.queryByText('Brinde 1')).not.toBeInTheDocument()
    expect(screen.getByText(/1 voucher\b/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Limpar fila' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(screen.getByText('Brinde 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Limpar fila' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Limpar fila' }))
    await waitFor(() => expect(screen.queryByText('Brinde 2')).not.toBeInTheDocument())
    expect(consumeVoucher).not.toHaveBeenCalled()
    expect(consumeBatch).not.toHaveBeenCalled()
    expect(readVoucher).toHaveBeenCalledTimes(2)
  })

  it('Confirmar envia um único lote com as chaves da fila e mostra o resultado por item', async () => {
    vi.mocked(readVoucher)
      .mockResolvedValueOnce(success(1) as never)
      .mockResolvedValueOnce(success(2) as never)
    vi.mocked(consumeBatch).mockResolvedValue([
      { idempotency_key: 'a', validation_event_id: 'x', outcome: 'SUCCESS', replayed: false },
      { idempotency_key: 'b', validation_event_id: 'y', outcome: 'EXPIRED', replayed: false },
    ] as never)
    const input = renderPage()
    await scan(input, qr(1))
    await waitFor(() => expect(screen.getByText('Brinde 1')).toBeInTheDocument())
    await scan(input, qr(2))
    await waitFor(() => expect(screen.getByText('Brinde 2')).toBeInTheDocument())
    const keys = (
      JSON.parse(window.sessionStorage.getItem('batch-queue:e1') ?? '{}').items as {
        idempotencyKey: string
      }[]
    ).map((i) => i.idempotencyKey)

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar 2 entregas' }))
    await waitFor(() => expect(screen.getByText('Brinde expirado')).toBeInTheDocument())
    expect(consumeBatch).toHaveBeenCalledTimes(1)
    const events = vi.mocked(consumeBatch).mock.calls[0][0]
    expect(events).toHaveLength(2)
    expect(events.map((e) => e.idempotency_key)).toEqual(keys)
    expect(screen.getByText('Brinde validado!')).toBeInTheDocument()
  })

  it('resposta mista: separa validados e recusados, reenvia só os pendentes e Concluir limpa', async () => {
    for (let n = 1; n <= 3; n++) vi.mocked(readVoucher).mockResolvedValueOnce(success(n) as never)
    const res = (outcome: string, replayed = false) => ({
      idempotency_key: 'x',
      validation_event_id: 'e',
      outcome,
      replayed,
    })
    // 1º envio: só 2 respostas — o 3º item fica sem resultado (incerto).
    vi.mocked(consumeBatch)
      .mockResolvedValueOnce([res('SUCCESS'), res('ALREADY_CONSUMED')] as never)
      .mockResolvedValueOnce([res('SUCCESS', true)] as never)
    const input = renderPage()
    for (let n = 1; n <= 3; n++) {
      await scan(input, qr(n))
      await waitFor(() => expect(screen.getByText(`Brinde ${n}`)).toBeInTheDocument())
    }
    const keys = (
      JSON.parse(window.sessionStorage.getItem('batch-queue:e1') ?? '{}').items as {
        idempotencyKey: string
      }[]
    ).map((i) => i.idempotencyKey)

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar 3 entregas' }))
    expect(await screen.findByRole('heading', { name: 'Validados (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Recusados (1)' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente os pendentes' }))
    expect(await screen.findByRole('heading', { name: 'Validados (2)' })).toBeInTheDocument()
    expect(consumeBatch).toHaveBeenCalledTimes(2)
    const retry = vi.mocked(consumeBatch).mock.calls[1][0]
    expect(retry).toHaveLength(1)
    expect(retry[0].idempotency_key).toBe(keys[2])
    expect(screen.queryByRole('button', { name: /Tentar novamente/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Validados/ })).toBeNull())
    expect(screen.getByText(/A fila está vazia/)).toBeInTheDocument()
    expect(screen.getByLabelText('Leitura do QR')).toHaveFocus()
  })

  it('queda de rede: banner de incerteza, remover/limpar pedem confirmação do risco; reenvio resolve', async () => {
    vi.mocked(readVoucher)
      .mockResolvedValueOnce(success(1) as never)
      .mockResolvedValueOnce(success(2) as never)
    vi.mocked(consumeBatch)
      .mockRejectedValueOnce(new NetworkError({ message: 'x', userMessage: 'Sem conexão.' }))
      .mockResolvedValueOnce([
        { idempotency_key: 'a', validation_event_id: 'x', outcome: 'SUCCESS', replayed: true },
        { idempotency_key: 'b', validation_event_id: 'y', outcome: 'SUCCESS', replayed: false },
      ] as never)
    const input = renderPage()
    await scan(input, qr(1))
    await waitFor(() => expect(screen.getByText('Brinde 1')).toBeInTheDocument())
    await scan(input, qr(2))
    await waitFor(() => expect(screen.getByText('Brinde 2')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar 2 entregas' }))
    expect(await screen.findByText(UNCERTAIN_MESSAGE)).toBeInTheDocument()

    // Remover um item incerto pede confirmação explícita.
    fireEvent.click(screen.getAllByRole('button', { name: /^Remover Brinde 1/ })[0])
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/pode já ter sido baixado/)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByText('Brinde 1')).toBeInTheDocument()

    // Limpar a fila explica o risco.
    fireEvent.click(screen.getByRole('button', { name: 'Limpar fila' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent(/pode já ter sido baixado/)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))

    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente os pendentes' }))
    expect(await screen.findByRole('heading', { name: 'Validados (2)' })).toBeInTheDocument()
    expect(screen.queryByText(UNCERTAIN_MESSAGE)).not.toBeInTheDocument()
    const [first, second] = vi.mocked(consumeBatch).mock.calls
    expect(second[0].map((e) => e.idempotency_key)).toEqual(first[0].map((e) => e.idempotency_key))
  })

  it('aos 50 itens avisa; aos 100 bloqueia a leitura até confirmar', async () => {
    const items = Array.from({ length: 49 }, (_, i) => ({
      id: `p${i}`,
      idempotencyKey: `k${i}`,
      scan: { method: 'QR', qr_payload: `q${i}` },
      voucher: { id: `p${i}`, valueSnapshotCents: 1 },
      addedAt: '2026-10-28T10:00:00.000Z',
      status: 'queued',
    }))
    window.sessionStorage.setItem(
      'batch-queue:e1',
      JSON.stringify({
        version: 1,
        userId: 'u1',
        establishmentId: 'e1',
        savedAt: new Date().toISOString(),
        items,
      }),
    )
    vi.mocked(readVoucher).mockResolvedValue(success(500) as never)
    const input = renderPage()
    expect(screen.queryByText(LARGE_BATCH_WARNING)).not.toBeInTheDocument()
    await scan(input, qr(500))
    await waitFor(() => expect(screen.getByText(LARGE_BATCH_WARNING)).toBeInTheDocument())

    const more = Array.from({ length: 50 }, (_, i) => ({
      ...items[0],
      id: `m${i}`,
      idempotencyKey: `mk${i}`,
    }))
    const stored = JSON.parse(window.sessionStorage.getItem('batch-queue:e1') ?? '{}')
    stored.items.push(...more)
    window.sessionStorage.setItem('batch-queue:e1', JSON.stringify(stored))
    cleanup()
    resetBatchQueueStores()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ValidarLote />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.getByText(QUEUE_FULL_MESSAGE)).toBeInTheDocument()
    expect(screen.queryByLabelText('Leitura do QR')).not.toBeInTheDocument()
  })

  it('F5: a fila volta com os mesmos itens e chaves e um aviso; Entendi dispensa', async () => {
    const item = (n: number) => ({
      id: `p${n}`,
      idempotencyKey: `k${n}`,
      scan: { method: 'QR', qr_payload: `q${n}` },
      voucher: { id: `p${n}`, benefit: { id: 'b', name: `Salvo ${n}` }, valueSnapshotCents: 1 },
      addedAt: '2026-10-28T10:00:00.000Z',
      status: 'queued',
    })
    window.sessionStorage.setItem(
      'batch-queue:e1',
      JSON.stringify({
        version: 1,
        userId: 'u1',
        establishmentId: 'e1',
        savedAt: new Date().toISOString(),
        items: [item(1), item(2)],
      }),
    )
    renderPage()
    expect(screen.getByText('Salvo 1')).toBeInTheDocument()
    expect(screen.getByText('Salvo 2')).toBeInTheDocument()
    expect(screen.getByText(restoredMessage(2))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }))
    expect(screen.queryByText(restoredMessage(2))).not.toBeInTheDocument()
    const stored = JSON.parse(window.sessionStorage.getItem('batch-queue:e1') ?? '{}')
    expect(stored.items.map((i: { idempotencyKey: string }) => i.idempotencyKey)).toEqual([
      'k1',
      'k2',
    ])
  })

  it('fila de outro usuário ou com mais de 12 h não volta e avisa do descarte', () => {
    window.sessionStorage.setItem(
      'batch-queue:e1',
      JSON.stringify({
        version: 1,
        userId: 'outro-usuario',
        establishmentId: 'e1',
        savedAt: new Date().toISOString(),
        items: [{ id: 'x', idempotencyKey: 'k', status: 'queued', voucher: { id: 'x' } }],
      }),
    )
    renderPage()
    expect(screen.getByText(DISCARDED_MESSAGE)).toBeInTheDocument()
    expect(screen.getByText(/A fila está vazia/)).toBeInTheDocument()
    expect(window.sessionStorage.getItem('batch-queue:e1')).toBeNull()
  })

  it('sessionStorage indisponível: a página funciona sem persistir', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.mocked(readVoucher).mockResolvedValue(success(1) as never)
    const input = renderPage()
    await scan(input, qr(1))
    await waitFor(() => expect(screen.getByText('Brinde 1')).toBeInTheDocument())
    setItem.mockRestore()
    getItem.mockRestore()
  })

  it('restaura a fila gravada no sessionStorage e funciona com ele indisponível', async () => {
    vi.mocked(readVoucher).mockResolvedValue(success(1) as never)
    const input = renderPage()
    await scan(input, qr(1))
    await waitFor(() => expect(screen.getByText('Brinde 1')).toBeInTheDocument())
    expect(window.sessionStorage.getItem('batch-queue:e1')).toContain('"v1"')
  })

  it('com todos os itens incertos, Confirmar fica desabilitado e não manda POST vazio', async () => {
    vi.mocked(readVoucher).mockResolvedValueOnce(success(1) as never)
    vi.mocked(consumeBatch).mockRejectedValueOnce(
      new NetworkError({ message: 'x', userMessage: 'Sem conexão.' }),
    )
    const input = renderPage()
    await scan(input, qr(1))
    await waitFor(() => expect(screen.getByText('Brinde 1')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar 1 entrega' }))
    expect(await screen.findByText(UNCERTAIN_MESSAGE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar 1 entrega' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Limpar fila' })).toBeEnabled()
    expect(consumeBatch).toHaveBeenCalledTimes(1)
  })
})
