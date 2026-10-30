import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { Verification } from './Verification'
import { getVoucher } from '../features/vouchers/api/vouchers-api'
import type { Voucher } from '../features/vouchers/types/voucher.types'

vi.mock('../features/vouchers/api/vouchers-api', () => ({ getVoucher: vi.fn() }))

const VOUCHER = {
  id: 'v-1',
  code: '8583G2',
  status: 'ISSUED',
  valueSnapshotCents: 15000,
  issuedAt: '2026-09-01T10:00:00.000Z',
  expiresAt: '2026-12-01T10:00:00.000Z',
} as unknown as Voucher

function renderVerification() {
  return renderWithProviders(<Verification />, {
    user: paganaUser(),
    initialEntries: ['/consultar'],
  })
}

function consult(code: string) {
  fireEvent.change(screen.getByPlaceholderText('CÓDIGO BRINDE'), { target: { value: code } })
  fireEvent.submit(screen.getByPlaceholderText('CÓDIGO BRINDE').closest('form')!)
}

describe('Verification', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('código válido: consulta em caixa alta (aparado) e abre o resultado com o código', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderVerification()

    consult('  8583g2 ')

    await waitFor(() => expect(getVoucher).toHaveBeenCalledWith('8583G2'))
    expect((await screen.findAllByText('8583G2')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Código não encontrado no sistema GAV.')).toBeNull()
  })

  it('código inexistente: mostra "Código não encontrado no sistema GAV."', async () => {
    vi.mocked(getVoucher).mockRejectedValue(new Error('404'))
    renderVerification()

    consult('ZZZZZZ')

    expect(await screen.findByText('Código não encontrado no sistema GAV.')).toBeInTheDocument()
  })

  it('cortesia (quantitativeReference): mostra "Cortesia", nunca "R$ 0,00"', async () => {
    vi.mocked(getVoucher).mockResolvedValue({
      ...VOUCHER,
      valueSnapshotCents: 0,
      quantitativeReference: true,
      benefitName: 'Jantar cortesia',
    } as unknown as Voucher)
    renderVerification()

    consult('8583G2')

    expect((await screen.findAllByText('Jantar cortesia')).length).toBeGreaterThan(0)
    expect(screen.getByText('Cortesia')).toBeInTheDocument()
    expect(screen.queryByText(/R\$\s*0,00/)).toBeNull()
  })

  it('campo vazio: não consulta', () => {
    renderVerification()

    // `handleValidate` retorna de forma síncrona no `if (!searchCode.trim())
    // return`: sem assincronia nenhuma a esperar aqui.
    consult('   ')

    expect(getVoucher).not.toHaveBeenCalled()
  })

  it('código CANCELLED: mostra "Cancelado", o motivo e a data, sem a justificativa (PP-147)', async () => {
    vi.mocked(getVoucher).mockResolvedValue({
      ...VOUCHER,
      status: 'CANCELLED',
      issueJustification: 'justificativa de emissão',
      cancellation: {
        reason: 'TSE_REVERSED',
        at: '2026-10-20T12:00:00.000Z',
        byUserId: null,
        replacedBy: { id: 'v-2', code: 'NOVO123' },
        justification: 'texto secreto',
      },
    } as unknown as Voucher)
    renderVerification()

    consult('8583G2')

    expect(await screen.findByText('Cancelado')).toBeInTheDocument()
    expect(screen.getByText('Estornado no TSE')).toBeInTheDocument()
    expect(screen.getByText(/Cancelado em/)).toBeInTheDocument()
    expect(screen.queryByText('Bloqueado')).toBeNull()
    expect(screen.queryByText(/texto secreto/)).toBeNull()
    expect(screen.queryByText(/justificativa de emissão/)).toBeNull()
    expect(screen.queryByText(/NOVO123/)).toBeNull()
  })

  it('código BLOCKED continua "Bloqueado"', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'BLOCKED' } as unknown as Voucher)
    renderVerification()

    consult('8583G2')

    expect(await screen.findByText('Bloqueado')).toBeInTheDocument()
  })
})
