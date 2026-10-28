import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Consultar } from './Consultar'
import { readVoucher } from '../../features/validation/api/validations-api'
import { ApiError } from '../../lib/api/api-error'
import { resolveUserMessage } from '../../lib/errors'
import { notify } from '../../components/@core/CustomToast'
import type { ValidationOutcome } from '../../features/validation/types/validation.types'

vi.mock('../../features/validation/api/validations-api', () => ({ readVoucher: vi.fn() }))
// Sem sessão no teste, um 403 seria lido como fim de sessão (o toast calaria).
vi.mock('../../lib/api/api-client', () => ({ isSessionEndError: () => false }))
vi.mock('../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Consultar />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return screen.getByPlaceholderText('CÓDIGO BRINDE') as HTMLInputElement
}

const submit = () => screen.getByRole('button', { name: 'CONSULTAR' })

describe('Consultar', () => {
  beforeEach(() => {
    vi.mocked(readVoucher).mockReset()
    vi.mocked(notify.error).mockReset()
  })

  it('código válido dispara o READ com method CODE, sem CONSUME', async () => {
    vi.mocked(readVoucher).mockResolvedValue({ outcome: 'SUCCESS', voucher_details: {} } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: 'k7m2qx' } })
    expect(input.value).toBe('K7M2QX')
    fireEvent.click(submit())
    await waitFor(() => expect(readVoucher).toHaveBeenCalledTimes(1))
    const request = vi.mocked(readVoucher).mock.calls[0][0]
    expect(request).toMatchObject({ method: 'CODE', code: 'K7M2QX' })
    expect(request.idempotency_key).toBeTruthy()
    expect(JSON.stringify(vi.mocked(readVoucher).mock.calls)).not.toContain('CONSUME')
  })

  it.each(['K7M2Q', 'K7M2QXX', 'K7M2Q0', 'K7M2Q1', 'K7M2QI', 'K7M2QO', 'K7M 2Q'])(
    '%s não envia: botão desabilitado e Enter não consulta',
    (value) => {
      const input = renderPage()
      fireEvent.change(input, { target: { value } })
      expect(submit()).toBeDisabled()
      fireEvent.submit(input.closest('form')!)
      expect(readVoucher).not.toHaveBeenCalled()
    },
  )

  it('SUCCESS vira "Disponível para entrega", sem "Brinde validado" nem botão de baixa', async () => {
    vi.mocked(readVoucher).mockResolvedValue({
      outcome: 'SUCCESS',
      voucher_details: { benefit: { id: 'b', name: 'Brinde X' } },
    } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: 'K7M2QX' } })
    fireEvent.click(submit())
    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('Disponível para entrega')
    expect(status).toHaveTextContent('Brinde X')
    expect(screen.queryByText(/Brinde validado/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Concluir|Confirmar|Baixa|Dar baixa/i })).toBeNull()
  })

  it.each<[ValidationOutcome, string]>([
    ['ALREADY_CONSUMED', 'Já utilizado'],
    ['EXPIRED', 'Brinde expirado'],
    ['WRONG_ESTABLISHMENT', 'Local inválido'],
    ['UNKNOWN_CODE', 'Código inválido'],
    ['BLOCKED', 'Voucher bloqueado'],
  ])('%s renderiza o desfecho', async (outcome, title) => {
    vi.mocked(readVoucher).mockResolvedValue({ outcome } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: 'K7M2QX' } })
    fireEvent.click(submit())
    await waitFor(() => expect(screen.getByRole('status')).toHaveAttribute('data-outcome', outcome))
    expect(screen.getByRole('status')).toHaveTextContent(title)
    expect(readVoucher).toHaveBeenCalledTimes(1)
  })

  it('403 mostra o texto de validation.read', async () => {
    const error = new ApiError({
      message: 'x',
      status: 403,
      op: 'validation.read',
      userMessage: resolveUserMessage({ op: 'validation.read', status: 403 }),
    })
    vi.mocked(readVoucher).mockRejectedValue(error)
    const input = renderPage()
    fireEvent.change(input, { target: { value: 'K7M2QX' } })
    fireEvent.click(submit())
    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    expect(vi.mocked(notify.error).mock.calls[0][1]).toBe(
      'Seu usuário não tem permissão para ler vouchers. Peça ao administrador para revisar suas permissões.',
    )
    expect(screen.queryByRole('status')).toBeNull()
  })
})
