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

  it('voucher de cortesia mostra "Cortesia" e não R$ 0,00 (PP-668)', async () => {
    vi.mocked(getVoucher).mockResolvedValue({
      ...VOUCHER,
      valueSnapshotCents: 0,
      quantitativeReference: true,
    } as unknown as Voucher)
    renderVerification()

    consult('8583G2')

    expect(await screen.findByText('Cortesia')).toBeInTheDocument()
    expect(screen.queryByText(/R\$\s*0,00/)).toBeNull()
  })

  it('voucher comum segue com o valor em reais (PP-668)', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderVerification()

    consult('8583G2')

    expect(await screen.findByText(/R\$\s*150,00/)).toBeInTheDocument()
    expect(screen.queryByText('Cortesia')).toBeNull()
  })

  it('resposta sem code: o ticket mostra "—" e nenhum botão de copiar', async () => {
    const { code: _omitido, ...semCode } = VOUCHER as Voucher & { code?: string }
    void _omitido
    vi.mocked(getVoucher).mockResolvedValue(semCode as unknown as Voucher)
    renderVerification()

    consult('ABC123')

    await waitFor(() => expect(getVoucher).toHaveBeenCalled())
    expect((await screen.findAllByText('—')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Copiar código' })).toBeNull()
  })

  it('código inexistente: mostra "Código não encontrado no sistema GAV."', async () => {
    vi.mocked(getVoucher).mockRejectedValue(new Error('404'))
    renderVerification()

    consult('ZZZZZZ')

    expect(await screen.findByText('Código não encontrado no sistema GAV.')).toBeInTheDocument()
  })

  it('campo vazio: não consulta', () => {
    renderVerification()

    // `handleValidate` retorna de forma síncrona no `if (!searchCode.trim())
    // return`: sem assincronia nenhuma a esperar aqui.
    consult('   ')

    expect(getVoucher).not.toHaveBeenCalled()
  })
})
