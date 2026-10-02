import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { VoucherDetails } from './VoucherDetails'
import { getVoucher } from '../features/vouchers/api/vouchers-api'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { ApiError } from '../lib/api/api-error'

vi.mock('../features/vouchers/api/vouchers-api', () => ({
  getVoucher: vi.fn(),
  downloadVoucherPdf: vi.fn(),
  sendVoucherEmail: vi.fn(),
}))

const plain = (s: string) => s.replaceAll(String.fromCharCode(160), ' ')

const VOUCHER: Voucher = {
  id: 'v-1',
  code: 'K7M2QX',
  status: 'VALIDATED',
  origin: 'INTERNAL',
  benefit: { id: 'b-1', name: 'Jantar', valueOptionsCents: [5000, 10000, 15000] },
  beneficiary: { id: 'ben-1', name: 'Padaria Bela Vista', email: 'p@example.com' },
  beneficiaryKind: 'COMPANY',
  establishment: { id: 'e-1', name: 'LAGOA DO PARAISO', city: 'Jijoca' },
  issuerCompany: { id: 'c-1', name: 'SALINAS PREMIUM RESORT' },
  salesUnit: null,
  valueSnapshotCents: 10000,
  issuedAt: '2026-09-01T10:00:00.000Z',
  expiresAt: '2026-12-01T10:00:00.000Z',
  consumedAt: null,
  consumedPeriod: '2026-10',
}

function renderPage(
  user = paganaUser({ permissions: ['canIssueVouchers'] }),
  path = '/vouchers/K7M2QX',
) {
  return renderWithProviders(
    <Routes>
      <Route path="/vouchers/:idOrCode" element={<VoucherDetails />} />
      <Route path="/vouchers" element={<p>LISTA</p>} />
    </Routes>,
    { user, initialEntries: [path] },
  )
}

describe('VoucherDetails', () => {
  afterEach(() => vi.clearAllMocks())

  it('mostra cabeçalho, cartões e ações conforme permissão', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage()

    expect(await screen.findByRole('heading', { name: 'K7M2QX' })).toBeInTheDocument()
    expect(screen.getByText('Reservado')).toBeInTheDocument()
    expect(getVoucher).toHaveBeenCalledWith('K7M2QX')
    expect(screen.getByText(/^R\$.100,00$/, { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByText('SALINAS PREMIUM RESORT')).toBeInTheDocument()
    expect(screen.getByText('2026-10')).toBeInTheDocument()
    // lista do benefício, com o valor oficial destacado
    expect(screen.getByText(/R\$.50,00/)).toBeInTheDocument()
    expect(screen.getByText(/R\$.150,00/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /PDF/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /e-mail/i })).toBeInTheDocument()
    expect(plain(document.body.textContent ?? '')).toContain('Ainda não consumido')
  })

  it('resolve também por id', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage(undefined, '/vouchers/v-1')
    await screen.findByRole('heading', { name: 'K7M2QX' })
    expect(getVoucher).toHaveBeenCalledWith('v-1')
  })

  it('404 volta para a lista', async () => {
    vi.mocked(getVoucher).mockRejectedValue(new ApiError({ message: 'x', status: 404 }))
    renderPage()
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
  })

  it('erro oferece tentar novamente', async () => {
    vi.mocked(getVoucher).mockRejectedValue(new ApiError({ message: 'x', status: 500 }))
    renderPage()
    expect(await screen.findByRole('button', { name: /tentar novamente/i })).toBeInTheDocument()
  })

  it('sem canIssueVouchers não há reenvio de e-mail', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage(paganaUser({ permissions: [] }))
    await screen.findByRole('heading', { name: 'K7M2QX' })
    expect(screen.queryByRole('button', { name: /e-mail/i })).toBeNull()
  })
})
