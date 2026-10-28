import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Validar } from './Validar'
import { readVoucher } from '../../features/validation/api/validations-api'
import { ApiError } from '../../lib/api/api-error'
import { resolveUserMessage } from '../../lib/errors'
import { notify } from '../../components/@core/CustomToast'

const state = vi.hoisted(() => ({ canCode: false }))

vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: () => state.canCode }),
}))
vi.mock('../../features/validation/api/validations-api', () => ({ readVoucher: vi.fn() }))
vi.mock('../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}))

const QR = 'eyJ2IjoxfQ.c2ln'

function renderPage() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Validar />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return screen.getByLabelText('Leitura do QR')
}

describe('Validar', () => {
  beforeEach(() => {
    state.canCode = false
    vi.mocked(readVoucher).mockReset()
    vi.mocked(notify.error).mockReset()
  })

  it('SUCCESS mostra o voucher lido sem segunda chamada', async () => {
    vi.mocked(readVoucher).mockResolvedValue({
      idempotency_key: 'k',
      validation_event_id: 'e',
      outcome: 'SUCCESS',
      replayed: false,
      voucher_details: { benefit: { id: 'b', name: 'Brinde X' }, code: 'K7M2QX' },
    } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: QR } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Brinde X · K7M2QX'))
    expect(readVoucher).toHaveBeenCalledTimes(1)
    expect(vi.mocked(readVoucher).mock.calls[0][0]).toMatchObject({ method: 'QR', qr_payload: QR })
  })

  it('SUCCESS sem code no voucher não quebra (code opcional)', async () => {
    vi.mocked(readVoucher).mockResolvedValue({
      outcome: 'SUCCESS',
      voucher_details: { benefit: { id: 'b', name: 'Brinde X' } },
    } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: QR } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Brinde X'))
  })

  it('recusa devolve o resultado na tela, sem segunda chamada', async () => {
    vi.mocked(readVoucher).mockResolvedValue({ outcome: 'EXPIRED' } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: QR } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    await waitFor(() => expect(screen.getByRole('status')).toHaveAttribute('data-outcome', 'EXPIRED'))
    expect(readVoucher).toHaveBeenCalledTimes(1)
  })

  it('erro mostra o texto do dicionário (429 de validation.read) e um toast só', async () => {
    vi.mocked(readVoucher).mockRejectedValue(new ApiError({
        message: 'x',
        status: 429,
        op: 'validation.read',
        // O api-client resolve o texto do dicionário ao lançar.
        userMessage: resolveUserMessage({ op: 'validation.read', status: 429 }),
      }))
    const input = renderPage()
    fireEvent.change(input, { target: { value: QR } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    expect(vi.mocked(notify.error).mock.calls[0][1]).toBe(
      'Muitas leituras em sequência. Aguarde alguns segundos e tente de novo.',
    )
  })

  it('código sem canConsumeByCode não chama a API', async () => {
    const input = renderPage()
    fireEvent.change(input, { target: { value: 'K7M2QX' } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    expect(readVoucher).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })
})
