import { fireEvent, screen, waitFor } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { VoucherDetails } from './VoucherDetails'
import {
  getVoucher,
  getVoucherNotifications,
  getVoucherTimeline,
  getVoucherTse,
} from '../features/vouchers/api/vouchers-api'
import { downloadVoucherTicket } from '../features/vouchers/download-voucher-ticket'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { ApiError } from '../lib/api/api-error'

vi.mock('../features/vouchers/api/vouchers-api', () => ({
  getVoucher: vi.fn(),
  getVoucherTimeline: vi.fn(),
  getVoucherNotifications: vi.fn(),
  getVoucherTse: vi.fn(),
  downloadVoucherPdf: vi.fn(),
  sendVoucherEmail: vi.fn(),
}))
vi.mock('../features/vouchers/download-voucher-ticket', () => ({
  downloadVoucherTicket: vi.fn(),
}))

const CONSUMED: Voucher = {
  id: 'v-1',
  code: 'K7M2QX',
  status: 'CONSUMED',
  origin: 'INTERNAL',
  benefit: { id: 'b-1', name: 'Jantar de casal' },
  beneficiary: { id: 'c-1', name: 'Ana e Bruno' },
  beneficiaryKind: 'COUPLE',
  establishment: { id: 'e-1', name: 'LAGOA DO PARAISO', city: 'Jijoca' },
  issuerCompany: { id: 'co-1', name: 'SALINAS PREMIUM RESORT' },
  salesUnit: null,
  valueSnapshotCents: 12345,
  issuedAt: '2026-09-01T10:00:00.000Z',
  expiresAt: '2026-12-01T10:00:00.000Z',
  consumedAt: '2026-10-28T15:07:00.000Z',
  consumedPeriod: '2026-10',
}

function renderPartner(permissions: string[], state?: unknown) {
  return renderWithProviders(
    <Routes>
      <Route path="/parceiro/vouchers/:id" element={<VoucherDetails partnerScope />} />
      <Route path="/parceiro/hoje" element={<p>HOJE</p>} />
      <Route path="/parceiro/extratos" element={<p>EXTRATOS</p>} />
    </Routes>,
    {
      user: paganaUser({ establishmentId: 'e-1', pagana: false, permissions }),
      initialEntries: [{ pathname: '/parceiro/vouchers/v-1', state }],
    },
  )
}

const forbidden = () => Promise.reject(new ApiError({ message: 'x', status: 403 }))

describe('VoucherDetails no escopo do parceiro (PP-543)', () => {
  beforeEach(() => {
    vi.mocked(getVoucherTimeline).mockImplementation(forbidden)
    vi.mocked(getVoucherNotifications).mockImplementation(forbidden)
    vi.mocked(getVoucherTse).mockImplementation(forbidden)
  })
  afterEach(() => vi.resetAllMocks())

  it('abre o detalhe com casal, brinde, valor e data/hora de consumo, e a trilha Início › Hoje › Voucher', async () => {
    vi.mocked(getVoucher).mockResolvedValue(CONSUMED)
    renderPartner(['canReadQrCodeAndCode'])
    expect(await screen.findAllByText('Ana e Bruno')).not.toHaveLength(0)
    expect(screen.getAllByText('Jantar de casal').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/R\$\s*123,45/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/28\/10\/2026/).length).toBeGreaterThan(0)
    const trail = screen.getByRole('navigation', { name: 'Trilha' })
    expect(trail).toHaveTextContent('Início › Hoje › Voucher')
    expect(vi.mocked(getVoucher)).toHaveBeenCalledWith('v-1')
  })

  it('esconde o bloco de estabelecimento na tela (só o comprovante o leva)', async () => {
    vi.mocked(getVoucher).mockResolvedValue(CONSUMED)
    renderPartner(['canReadQrCodeAndCode'])
    await screen.findAllByText('Ana e Bruno')
    // Uma ocorrência: a do comprovante de impressão, escondida na tela.
    expect(screen.getAllByText('LAGOA DO PARAISO')).toHaveLength(1)
    expect(screen.getByRole('region', { name: 'Comprovante' })).toHaveClass('hidden')
  })

  it('sem permissão não chama /notifications nem /tse, e não mostra essas seções', async () => {
    vi.mocked(getVoucher).mockResolvedValue(CONSUMED)
    renderPartner(['canReadQrCodeAndCode'])
    await screen.findAllByText('Ana e Bruno')
    await waitFor(() => expect(getVoucherTimeline).toHaveBeenCalled())
    expect(getVoucherNotifications).not.toHaveBeenCalled()
    expect(getVoucherTse).not.toHaveBeenCalled()
    expect(screen.queryByText('Envios')).not.toBeInTheDocument()
    expect(screen.queryByText('TSE')).not.toBeInTheDocument()
  })

  it('com as permissões, as seções são pedidas', async () => {
    vi.mocked(getVoucher).mockResolvedValue(CONSUMED)
    renderPartner(['canReadQrCodeAndCode', 'canIssueVouchers', 'canViewAudit'])
    await screen.findAllByText('Ana e Bruno')
    await waitFor(() => expect(getVoucherNotifications).toHaveBeenCalled())
    expect(getVoucherTse).toHaveBeenCalled()
  })

  it('Baixar PDF só com canIssueVouchers e status ISSUED/AVAILABLE; nunca Reenviar e-mail', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...CONSUMED, status: 'AVAILABLE', consumedAt: null })
    const { unmount } = renderPartner(['canReadQrCodeAndCode', 'canIssueVouchers'])
    const pdf = await screen.findByRole('button', { name: /Baixar PDF/ })
    fireEvent.click(pdf)
    expect(downloadVoucherTicket).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /Reenviar e-mail/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Imprimir comprovante/ })).not.toBeInTheDocument()
    unmount()

    renderPartner(['canReadQrCodeAndCode'])
    await screen.findAllByText('Ana e Bruno')
    expect(screen.queryByRole('button', { name: /Baixar PDF/ })).not.toBeInTheDocument()
  })

  it('voucher consumido: sem PDF (não renderizável), com "Imprimir comprovante"', async () => {
    vi.mocked(getVoucher).mockResolvedValue(CONSUMED)
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    renderPartner(['canReadQrCodeAndCode', 'canIssueVouchers'])
    const button = await screen.findByRole('button', { name: /Imprimir comprovante/ })
    expect(screen.queryByRole('button', { name: /Baixar PDF/ })).not.toBeInTheDocument()
    fireEvent.click(button)
    expect(print).toHaveBeenCalledTimes(1)
    print.mockRestore()
  })

  it('404 mostra "Não encontramos nenhum brinde" e não quebra', async () => {
    vi.mocked(getVoucher).mockRejectedValue(new ApiError({ message: 'x', status: 404 }))
    renderPartner(['canReadQrCodeAndCode'])
    expect(await screen.findByText('Não encontramos nenhum brinde.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar' })).toHaveAttribute('href', '/parceiro/hoje')
  })

  it('Voltar vai para Hoje, ou para a origem em location.state', async () => {
    vi.mocked(getVoucher).mockResolvedValue(CONSUMED)
    const { unmount } = renderPartner(['canReadQrCodeAndCode'])
    await screen.findAllByText('Ana e Bruno')
    expect(screen.getByRole('link', { name: /Voltar/ })).toHaveAttribute('href', '/parceiro/hoje')
    unmount()

    renderPartner(['canReadQrCodeAndCode'], { from: '/parceiro/extratos' })
    await screen.findAllByText('Ana e Bruno')
    expect(screen.getByRole('link', { name: /Voltar/ })).toHaveAttribute(
      'href',
      '/parceiro/extratos',
    )
  })

  it('origem fora de /parceiro/ é ignorada (sem redirecionamento aberto)', async () => {
    vi.mocked(getVoucher).mockResolvedValue(CONSUMED)
    renderPartner(['canReadQrCodeAndCode'], { from: 'https://evil.example/x' })
    await screen.findAllByText('Ana e Bruno')
    expect(screen.getByRole('link', { name: /Voltar/ })).toHaveAttribute('href', '/parceiro/hoje')
  })

  it('sem o código na resposta, o título é o casal (não um "—")', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...CONSUMED, code: undefined })
    renderPartner(['canReadQrCodeAndCode'])
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Ana e Bruno')
  })

  it('com o código, o título continua sendo o código', async () => {
    vi.mocked(getVoucher).mockResolvedValue(CONSUMED)
    renderPartner(['canReadQrCodeAndCode'])
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('K7M2QX')
  })
})
