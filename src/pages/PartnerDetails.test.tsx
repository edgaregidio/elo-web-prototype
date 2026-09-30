import { useEffect } from 'react'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useLocation } from 'react-router-dom'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { PartnerDetails } from './PartnerDetails'
import type { Establishment } from '../features/establishments/types/establishment.types'
import type {
  StatementDetail,
  StatementListItem,
} from '../features/statements/types/statement.types'
import { listStatements, transitionStatement } from '../features/statements/api/statements-api'
import {
  deactivateEstablishment,
  getEstablishment,
} from '../features/establishments/api/establishments-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

const establishment: Establishment = {
  id: 'establishment-1',
  name: 'LUGANO',
  document: '12.345.678/0001-00',
  city: 'Gramado - RS',
  segment: 'RESTAURANT',
  active: true,
  invoicePaymentTermDays: 30,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const approved: StatementListItem = {
  id: 'statement-1',
  establishmentId: establishment.id,
  period: '2026-08',
  status: 'APPROVED',
  consumedCount: 12,
  exceptionsApprovedCount: 0,
  totalDueCents: 120000,
  attachment: { key: 'k', present: true },
  statusChangedAt: '2026-09-01T00:00:00.000Z',
}

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useParams: () => ({ partnerId: 'establishment-1' }),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(() => Promise.resolve(establishment)),
  updateEstablishment: vi.fn(),
  deactivateEstablishment: vi.fn(),
}))

vi.mock('../features/statements/api/statements-api', () => ({
  listStatements: vi.fn(),
  getStatementDetail: vi.fn(),
  transitionStatement: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function page(items: StatementListItem[]) {
  return { items, total: items.length, limit: 10, offset: 0 }
}

// Com a PP-51, as transições da fatura (análise, aprovar/rejeitar, pagar)
// ficam atrás de canReviewStatements.
function renderPage() {
  return renderWithProviders(<PartnerDetails />, {
    user: paganaUser({ permissions: ['canManageMasterData', 'canReviewStatements'] }),
  })
}

// A mesma fatura aparece na lista (mobile, "Confirmar Pagamento") e na tabela
// (desktop, "Pagar"); os dois abrem o mesmo modal.
async function openConfirmModal(entry: 'mobile' | 'desktop' = 'mobile') {
  const name = entry === 'mobile' ? 'Confirmar Pagamento' : 'Pagar'
  fireEvent.click(await screen.findByRole('button', { name }))
  const heading = await screen.findByRole('heading', { name: 'Confirmar pagamento?' })
  return heading.closest('div') as HTMLElement
}

/** Reports every location the router commits, mirroring routes.test.tsx's probe. */
function LocationProbe({
  onLocation,
}: {
  onLocation: (location: { pathname: string; search: string }) => void
}) {
  const location = useLocation()
  useEffect(
    () => onLocation({ pathname: location.pathname, search: location.search }),
    [location, onLocation],
  )
  return null
}

function renderPageTracked({
  permissions,
  route,
  capabilities,
}: {
  permissions: string[]
  route?: string
  capabilities?: ReturnType<typeof paganaUser>['capabilities']
}) {
  let current: { pathname: string; search: string } | undefined
  const onLocation = (location: { pathname: string; search: string }) => {
    current = location
  }
  const result = renderWithProviders(
    <>
      <PartnerDetails />
      <LocationProbe onLocation={onLocation} />
    </>,
    {
      user: paganaUser({ permissions, ...(capabilities ? { capabilities } : {}) }),
      route,
    },
  )
  return {
    ...result,
    location: () => {
      if (!current) throw new Error('LocationProbe não montou')
      return current
    },
  }
}

describe('PartnerDetails', () => {
  afterEach(() => {
    vi.clearAllMocks()
    // Sem sobra de mockResolvedValueOnce/mockRejectedValue entre os testes.
    vi.mocked(listStatements).mockReset()
    vi.mocked(transitionStatement).mockReset()
  })

  it('mostra só dados reais do estabelecimento, sem contatos inventados', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))

    renderPage()

    expect(await screen.findByRole('heading', { name: 'LUGANO' })).toBeInTheDocument()
    expect(screen.getByText('Ativo')).toBeInTheDocument()
    expect(screen.getByText('Gramado - RS, Brasil')).toBeInTheDocument()
    expect(screen.getByText(establishment.document)).toBeInTheDocument()

    // Nada do antigo MOCK_PARTNERS (e-mail, telefone, site, gestor).
    for (const label of [/^e-?mail$/i, /^telefone$/i, /^site$/i, /^gestor/i, /^respons/i]) {
      expect(screen.queryByText(label)).toBeNull()
    }
    const body = document.body.textContent ?? ''
    expect(body).not.toMatch(/\(\d{2}\) \d{4,5}-\d{4}/)
    expect(body).not.toMatch(/www\./i)
  })

  it('mostra a trilha Início › Parceiros › LUGANO (PP-98)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))

    renderPage()

    await screen.findByRole('heading', { name: 'LUGANO' })
    const trilha = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(trilha).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
    expect(within(trilha).getByRole('link', { name: 'Parceiros' })).toHaveAttribute(
      'href',
      '/parceiros',
    )
    expect(within(trilha).getByText('LUGANO')).toHaveAttribute('aria-current', 'page')
  })

  it('sem canManageMasterData: "Parceiros" na trilha não é link (PP-101)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))

    renderWithProviders(<PartnerDetails />, {
      user: paganaUser({
        permissions: ['canViewPartnerStatementPage'],
      }),
    })

    await screen.findByRole('heading', { name: 'LUGANO' })
    const trilha = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(trilha).getByText('Parceiros').tagName).toBe('SPAN')
    expect(within(trilha).queryByRole('link', { name: 'Parceiros' })).not.toBeInTheDocument()
  })

  it('parceiro 404: com canManageMasterData vai para /parceiros, mantendo ?empresa= (PP-101 review)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))
    vi.mocked(getEstablishment).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 404', status: 404 }),
    )

    const { location } = renderPageTracked({
      permissions: ['canManageMasterData'],
      route: '/parceiros/establishment-1?empresa=c1',
    })

    await waitFor(() => expect(location().pathname).toBe('/parceiros'))
    expect(location().search).toBe('?empresa=c1')
  })

  it('parceiro 404: sem canManageMasterData vai para /, mantendo ?empresa= (PP-101 review)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))
    vi.mocked(getEstablishment).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 404', status: 404 }),
    )

    const { location } = renderPageTracked({
      permissions: ['canViewPartnerStatementPage'],
      route: '/parceiros/establishment-1?empresa=c1',
    })

    await waitFor(() => expect(location().pathname).toBe('/'))
    expect(location().search).toBe('?empresa=c1')
  })

  it('desativar o parceiro: sucesso volta para /parceiros mantendo ?empresa= (PP-101 review)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))
    vi.mocked(deactivateEstablishment).mockResolvedValue({ ...establishment, active: false })

    const { location } = renderPageTracked({
      permissions: ['canManageMasterData'],
      route: '/parceiros/establishment-1?empresa=c1',
      capabilities: withCapabilities('establishmentWrites'),
    })

    fireEvent.click(await screen.findByRole('button', { name: /desativar empreendimento/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Desativar' }))

    await waitFor(() => expect(location().pathname).toBe('/parceiros'))
    expect(location().search).toBe('?empresa=c1')
  })

  it('mostra o cabeçalho (Início › Parceiros › Parceiro) enquanto carrega (PP-98)', () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))
    vi.mocked(getEstablishment).mockImplementationOnce(() => new Promise(() => {}))

    renderPage()

    expect(screen.getByRole('heading', { name: 'Parceiro' })).toBeInTheDocument()
    const trilha = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(trilha).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
    expect(within(trilha).getByText('Parceiros')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('Carregando parceiro...')).toBeInTheDocument()
  })

  it('mostra o cabeçalho (Início › Parceiros › Parceiro) quando falha ao carregar (PP-98)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))
    vi.mocked(getEstablishment).mockRejectedValueOnce(new Error('falha de rede'))

    renderPage()

    expect(
      await screen.findByText('Não foi possível carregar o parceiro.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Parceiro' })).toBeInTheDocument()
    const trilha = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(trilha).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
    expect(within(trilha).getByText('Parceiros')).toHaveAttribute('aria-current', 'page')
  })

  it('"Confirmar pagamento" chama PATCH MARK_PAID e o "Paga" vem da API recarregada', async () => {
    vi.mocked(listStatements)
      .mockResolvedValueOnce(page([approved]))
      .mockResolvedValue(page([{ ...approved, status: 'PAID' }]))
    vi.mocked(transitionStatement).mockResolvedValue({
      ...approved,
      status: 'PAID',
    } as unknown as StatementDetail)

    renderPage()

    const modal = await openConfirmModal()
    expect(screen.queryAllByText('Paga')).toHaveLength(0)

    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
        action: 'MARK_PAID',
        reason: undefined,
      }),
    )
    // Pago só depois que a lista volta da API com status PAID.
    await waitFor(() => expect(listStatements).toHaveBeenCalledTimes(2))
    expect((await screen.findAllByText('Paga')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { name: 'Confirmar pagamento?' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Confirmar Pagamento' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Pagar' })).toBeNull()
  })

  it('o "Pagar" da tabela também chama PATCH MARK_PAID', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(transitionStatement).mockResolvedValue({
      ...approved,
      status: 'PAID',
    } as unknown as StatementDetail)

    renderPage()

    const modal = await openConfirmModal('desktop')
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
        action: 'MARK_PAID',
        reason: undefined,
      }),
    )
  })

  it('409 de fatura já paga em outra aba: recarrega da API e fecha o modal', async () => {
    vi.mocked(listStatements)
      .mockResolvedValueOnce(page([approved]))
      .mockResolvedValue(page([{ ...approved, status: 'PAID' }]))
    vi.mocked(transitionStatement).mockRejectedValue(
      new ApiError({
        message: 'A API respondeu com status 409',
        status: 409,
        code: 'STATEMENT_ILLEGAL_TRANSITION',
      }),
    )

    renderPage()

    const modal = await openConfirmModal()
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))

    await waitFor(() => expect(listStatements).toHaveBeenCalledTimes(2))
    expect((await screen.findAllByText('Paga')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { name: 'Confirmar pagamento?' })).toBeNull()
  })

  it('se o PATCH falha, a fatura não vira "Paga" no estado local', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(transitionStatement).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 500', status: 500 }),
    )

    renderPage()

    const modal = await openConfirmModal()
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))

    await waitFor(() => expect(transitionStatement).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(within(modal).getByRole('button', { name: 'Confirmar pagamento' })).toBeEnabled(),
    )
    expect(screen.queryAllByText('Paga')).toHaveLength(0)
    expect(screen.getByRole('heading', { name: 'Confirmar pagamento?' })).toBeInTheDocument()
  })

  it('404 ao rejeitar: recarrega da API e fecha o modal de rejeição', async () => {
    const inReview: StatementListItem = { ...approved, status: 'IN_REVIEW' }
    vi.mocked(listStatements)
      .mockResolvedValueOnce(page([inReview]))
      .mockResolvedValue(page([]))
    vi.mocked(transitionStatement).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 404', status: 404 }),
    )

    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Rejeitar' }))
    const heading = await screen.findByRole('heading', { name: 'Rejeitar Fatura?' })
    const modal = heading.closest('div') as HTMLElement
    fireEvent.change(within(modal).getByRole('textbox'), { target: { value: 'NF ilegível' } })
    fireEvent.click(within(modal).getByRole('button', { name: 'Rejeitar Fatura' }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
        action: 'REJECT',
        reason: 'NF ilegível',
      }),
    )
    await waitFor(() => expect(listStatements).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Rejeitar Fatura?' })).toBeNull(),
    )
  })

  it('Aprovar: confirma na modal e chama transitionStatement com APPROVE', async () => {
    const inReview: StatementListItem = { ...approved, status: 'IN_REVIEW' }
    vi.mocked(listStatements).mockResolvedValue(page([inReview]))
    vi.mocked(transitionStatement).mockResolvedValue({} as StatementDetail)

    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Aprovar' }))
    const heading = await screen.findByRole('heading', { name: 'Aprovar Fatura?' })
    const modal = heading.closest('div') as HTMLElement
    // Só abrir a modal não aprova nada.
    expect(transitionStatement).not.toHaveBeenCalled()
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar Aprovação' }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
        action: 'APPROVE',
        reason: undefined,
      }),
    )
  })

  it('Rejeitar exige motivo: sem texto o botão fica desabilitado; com motivo envia REJECT', async () => {
    const inReview: StatementListItem = { ...approved, status: 'IN_REVIEW' }
    vi.mocked(listStatements).mockResolvedValue(page([inReview]))
    vi.mocked(transitionStatement).mockResolvedValue({} as StatementDetail)

    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Rejeitar' }))
    const heading = await screen.findByRole('heading', { name: 'Rejeitar Fatura?' })
    const modal = heading.closest('div') as HTMLElement
    const confirm = within(modal).getByRole('button', { name: 'Rejeitar Fatura' })

    expect(confirm).toBeDisabled()
    fireEvent.click(confirm)
    // Só espaços também não conta como motivo.
    fireEvent.change(within(modal).getByRole('textbox'), { target: { value: '   ' } })
    expect(confirm).toBeDisabled()
    expect(transitionStatement).not.toHaveBeenCalled()

    fireEvent.change(within(modal).getByRole('textbox'), {
      target: { value: 'Valor divergente' },
    })
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
        action: 'REJECT',
        reason: 'Valor divergente',
      }),
    )
  })
})
