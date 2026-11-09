import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { Verification } from './Verification'
import { getVoucher } from '../features/vouchers/api/vouchers-api'
import type { Voucher } from '../features/vouchers/types/voucher.types'

vi.mock('../features/vouchers/api/vouchers-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/vouchers/api/vouchers-api')>()
  return { ...actual, getVoucher: vi.fn() }
})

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

  it('cortesia (quantitativeReference): mostra o selo "Cortesia" (PP-25), nunca "R$ 0,00"', async () => {
    vi.mocked(getVoucher).mockResolvedValue({
      ...VOUCHER,
      valueSnapshotCents: 0,
      quantitativeReference: true,
      benefitName: 'Jantar cortesia',
    } as unknown as Voucher)
    renderVerification()

    consult('8583G2')

    expect((await screen.findAllByText('Jantar cortesia')).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Cortesia' })).toBeInTheDocument()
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

const VALUED_VOUCHER: Voucher = {
  id: 'v-1',
  code: 'K7M2QX',
  status: 'AVAILABLE',
  benefit: { id: 'b-1', name: 'Jantar' },
  establishment: { id: 'e-1', name: 'LAGOA DO PARAISO', city: 'Jijoca' },
  valueSnapshotCents: 15000,
  issuedAt: '2026-09-01T10:00:00.000Z',
  expiresAt: '2026-12-01T10:00:00.000Z',
}

const plain = (s: string) => s.replaceAll(String.fromCharCode(160), ' ')

async function validar(voucher: Voucher) {
  vi.mocked(getVoucher).mockResolvedValue(voucher)
  const user = userEvent.setup()
  renderWithProviders(<Verification />, { user: paganaUser() })
  await user.type(screen.getByPlaceholderText('CÓDIGO BRINDE'), voucher.code ?? '')
  await user.click(screen.getByRole('button', { name: 'ESCANEAR' }))
  await screen.findByText('Brinde Autorizado')
}

describe('Verification — referência quantitativa (PP-95)', () => {
  afterEach(() => vi.clearAllMocks())

  it('quantitativo: mostra o benefício e o selo, sem valor em reais', async () => {
    await validar({
      ...VALUED_VOUCHER,
      benefit: { id: 'b-1', name: 'Cortesia de boas-vindas', quantitativeReference: true },
      valueSnapshotCents: 0,
      quantitativeReference: true,
    })

    expect(screen.getAllByText('Cortesia de boas-vindas').length).toBeGreaterThan(0)
    expect(screen.getByText('Cortesia')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/R\$/)
  })

  it('no cupom de fundo claro fixo, o selo mantém o tom claro também no modo dark', async () => {
    await validar({
      ...VOUCHER,
      benefit: { id: 'b-1', name: 'Cortesia de boas-vindas', quantitativeReference: true },
      valueSnapshotCents: 0,
      quantitativeReference: true,
    })

    const badge = screen.getByText('Cortesia')
    expect(badge.closest('.paper-surface')).not.toBeNull()
  })

  it('com valor: o valor em reais continua no recibo', async () => {
    await validar(VALUED_VOUCHER)

    expect(plain(document.body.textContent ?? '')).toContain('R$ 150,00')
    expect(screen.queryByText('Cortesia')).not.toBeInTheDocument()
  })
})
