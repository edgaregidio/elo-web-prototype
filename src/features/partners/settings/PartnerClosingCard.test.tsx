import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import type { User } from '../../auth/types/auth.types'
import type { Establishment } from '../../establishments/types/establishment.types'
import { updateEstablishment } from '../../establishments/api/establishments-api'
import { listCompanies } from '../../companies/api/companies-api'
import type { Company } from '../../companies/types/company.types'
import {
  listStatementWindows,
  updateStatementWindow,
} from '../../statement-windows/api/statement-windows-api'
import type { StatementWindow } from '../../statement-windows/types/statement-window.types'
import { PartnerClosingCard } from './PartnerClosingCard'

vi.mock('../../establishments/api/establishments-api', () => ({
  updateEstablishment: vi.fn(),
}))

vi.mock('../../companies/api/companies-api', () => ({
  listCompanies: vi.fn(),
}))

vi.mock('../../statement-windows/api/statement-windows-api', () => ({
  listStatementWindows: vi.fn(),
  updateStatementWindow: vi.fn(),
  listStatementWindowHistory: vi.fn(),
}))

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const establishment: Establishment = {
  id: 'est-lugano',
  name: 'LUGANO',
  document: '12345678000100',
  city: 'Gramado - RS',
  segment: 'RESTAURANT',
  active: true,
  invoicePaymentTermDays: 30,
  billingCompany: null,
  // Configurado: com troca agendada, já é o dia novo.
  statementClosingDay: 20,
  statementClosingDayEffectiveFrom: '2026-11',
  nextStatementCloseAt: '2026-11-01T00:00:00.000Z',
  companies: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const lugano: StatementWindow = {
  establishmentId: 'est-lugano',
  name: 'LUGANO',
  statementClosingDay: null,
  pendingClosingDay: 20,
  effectiveFrom: '2026-11',
  currentPeriod: '2026-10',
  nextStatementCloseAt: '2026-11-01T00:00:00.000Z',
  billingCompany: null,
  situation: 'OPEN_WINDOW',
  lastClosedPeriod: null,
}

function company(overrides: Partial<Company> = {}): Company {
  return {
    id: 'co-gramado',
    name: 'GAV SPE Gramado',
    acronym: 'GAV-GR',
    document: '11222333000181',
    tseId: null,
    policy: { status: 'ACTIVE', syncVouchers: true, sendIssuedEmail: true, syncFrom: null },
    policyRow: null,
    scopeEntry: { included: false, wholeCompany: false, syncFrom: null },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const ADMIN = paganaUser({
  permissions: ['canManageMasterData', 'canManageStatementWindows', 'canViewCompanyStructure'],
})

function renderCard(user: User = ADMIN, value: Establishment = establishment) {
  renderWithProviders(<PartnerClosingCard establishment={value} />, { user })
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('PartnerClosingCard (PP-68)', () => {
  it('com a flag das janelas, mostra o dia VIGENTE e a troca agendada', async () => {
    vi.mocked(listStatementWindows).mockResolvedValue({
      items: [lugano],
      total: 1,
      limit: 10,
      offset: 0,
    })
    renderCard()

    expect(await screen.findByText('Último dia do mês')).toBeInTheDocument()
    expect(screen.getByText('Troca agendada: Dia 20 a partir de Novembro/2026')).toBeInTheDocument()
    expect(screen.getByText('31/10/2026')).toBeInTheDocument()
    // Busca pelo CNPJ: é único, o nome não.
    expect(listStatementWindows).toHaveBeenCalledWith({ search: '12345678000100', limit: 10 })
  })

  it('"Alterar" abre o modal do dia com a janela do parceiro', async () => {
    vi.mocked(listStatementWindows).mockResolvedValue({
      items: [lugano],
      total: 1,
      limit: 10,
      offset: 0,
    })
    vi.mocked(updateStatementWindow).mockResolvedValue({
      ...lugano,
      pendingClosingDay: null,
      effectiveFrom: null,
    })
    renderCard()
    await screen.findByText('Último dia do mês')

    const row = screen.getByText('Dia de fechamento').closest('div')!.parentElement!
    fireEvent.click(within(row).getByRole('button', { name: /alterar/i }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText('Dia de fechamento')).toHaveValue('20')

    fireEvent.change(within(dialog).getByLabelText('Dia de fechamento'), {
      target: { value: 'last' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar troca' }))

    await waitFor(() => expect(updateStatementWindow).toHaveBeenCalledWith('est-lugano', null))
  })

  it('sem a flag das janelas, mostra só o que o cadastro sabe e não oferece "Alterar"', () => {
    renderCard(paganaUser({ permissions: ['canViewCompanyStructure'] }))

    expect(listStatementWindows).not.toHaveBeenCalled()
    // O configurado com troca agendada nunca aparece como vigente.
    expect(screen.getByText('Troca agendada: Dia 20 a partir de Novembro/2026')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /alterar/i })).not.toBeInTheDocument()
    expect(screen.getByText('Não definido')).toBeInTheDocument()
  })

  it('escolhe o CNPJ faturado; empresa sem CNPJ não pode ser escolhida', async () => {
    const user = userEvent.setup()
    vi.mocked(listStatementWindows).mockResolvedValue({
      items: [lugano],
      total: 1,
      limit: 10,
      offset: 0,
    })
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company(), company({ id: 'co-sem', name: 'SPE Sem Documento', document: null })],
      total: 2,
      limit: 200,
      offset: 0,
    })
    vi.mocked(updateEstablishment).mockResolvedValue({
      ...establishment,
      billingCompany: { id: 'co-gramado', name: 'GAV SPE Gramado', document: '11222333000181' },
    })
    renderCard()

    const row = screen.getByText('CNPJ faturado').closest('div')!.parentElement!
    fireEvent.click(within(row).getByRole('button', { name: /alterar/i }))

    await user.click(await screen.findByPlaceholderText('Buscar empresa...'))
    const blocked = await screen.findByRole('option', { name: /SPE Sem Documento/ })
    expect(blocked).toHaveAttribute('aria-disabled', 'true')
    expect(within(blocked).getByText('sem CNPJ no TSE')).toBeInTheDocument()

    await user.click(
      screen.getByRole('option', { name: /GAV SPE Gramado — 11\.222\.333\/0001-81/ }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(updateEstablishment).toHaveBeenCalledWith('est-lugano', {
        billingCompanyId: 'co-gramado',
      }),
    )
    expect(notify.success).toHaveBeenCalledWith('CNPJ faturado atualizado')
  })

  it('o 422 BILLING_COMPANY_WITHOUT_DOCUMENT tem mensagem própria', async () => {
    const user = userEvent.setup()
    vi.mocked(listStatementWindows).mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 })
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(updateEstablishment).mockRejectedValue(
      new ApiError({ status: 422, code: 'BILLING_COMPANY_WITHOUT_DOCUMENT', message: 'x' }),
    )
    renderCard()

    const row = screen.getByText('CNPJ faturado').closest('div')!.parentElement!
    fireEvent.click(within(row).getByRole('button', { name: /alterar/i }))
    await user.click(await screen.findByPlaceholderText('Buscar empresa...'))
    await user.click(await screen.findByRole('option', { name: /GAV SPE Gramado/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Falha ao salvar o CNPJ faturado',
        'Esta empresa não tem CNPJ cadastrado no TSE.',
      ),
    )
  })

  it('"Não definido" desfaz a configuração', async () => {
    const user = userEvent.setup()
    vi.mocked(listStatementWindows).mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 })
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(updateEstablishment).mockResolvedValue({ ...establishment, billingCompany: null })
    renderCard(ADMIN, {
      ...establishment,
      billingCompany: { id: 'co-gramado', name: 'GAV SPE Gramado', document: '11222333000181' },
    })

    expect(screen.getByText('GAV SPE Gramado — 11.222.333/0001-81')).toBeInTheDocument()
    const row = screen.getByText('CNPJ faturado').closest('div')!.parentElement!
    fireEvent.click(within(row).getByRole('button', { name: /alterar/i }))
    await user.click(await screen.findByPlaceholderText('Buscar empresa...'))
    await user.click(await screen.findByRole('option', { name: 'Não definido' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(updateEstablishment).toHaveBeenCalledWith('est-lugano', { billingCompanyId: null }),
    )
  })

  it('sem canManageMasterData, o CNPJ faturado é só leitura', () => {
    renderCard(paganaUser({ permissions: ['canManageStatementWindows'] }))

    const row = screen.getByText('CNPJ faturado').closest('div')!.parentElement!
    expect(within(row).queryByRole('button', { name: /alterar/i })).not.toBeInTheDocument()
  })

  it('sem canViewCompanyStructure, o CNPJ faturado é só leitura (as opções vêm de /companies)', () => {
    renderCard(paganaUser({ permissions: ['canManageMasterData', 'canManageStatementWindows'] }))

    const row = screen.getByText('CNPJ faturado').closest('div')!.parentElement!
    expect(within(row).queryByRole('button', { name: /alterar/i })).not.toBeInTheDocument()
  })

  it('sem a lista de empresas, não deixa salvar (salvar apagaria o CNPJ faturado)', async () => {
    vi.mocked(listStatementWindows).mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 })
    vi.mocked(listCompanies).mockRejectedValue(new ApiError({ status: 500, message: 'x' }))
    renderCard(ADMIN, {
      ...establishment,
      billingCompany: { id: 'co-gramado', name: 'GAV SPE Gramado', document: '11222333000181' },
    })

    const row = screen.getByText('CNPJ faturado').closest('div')!.parentElement!
    fireEvent.click(within(row).getByRole('button', { name: /alterar/i }))
    await waitFor(() => expect(listCompanies).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(updateEstablishment).not.toHaveBeenCalled()
  })

  it('a empresa atual aparece entre as opções mesmo fora da página carregada', async () => {
    const user = userEvent.setup()
    vi.mocked(listStatementWindows).mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 })
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    renderCard(ADMIN, {
      ...establishment,
      billingCompany: { id: 'co-outra', name: 'GAV SPE Canela', document: '11222333000262' },
    })

    const row = screen.getByText('CNPJ faturado').closest('div')!.parentElement!
    fireEvent.click(within(row).getByRole('button', { name: /alterar/i }))
    await user.click(await screen.findByPlaceholderText('Buscar empresa...'))
    expect(await screen.findByRole('option', { name: /GAV SPE Canela/ })).toBeInTheDocument()
  })
})
