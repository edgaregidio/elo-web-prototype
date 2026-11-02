import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import { listCompanies, listCompanyUnits } from '../features/companies/api/companies-api'
import { listStructurePending } from '../features/structure/api/structure-api'
import type { Company, BusinessUnit } from '../features/companies/types/company.types'
import type { StructurePendingItem } from '../features/structure/types/structure.types'
import { Structure } from './Structure'

vi.mock('../features/companies/api/companies-api', () => ({
  listCompanies: vi.fn(),
  listCompanyUnits: vi.fn(),
}))
vi.mock('../features/structure/api/structure-api', () => ({
  listStructurePending: vi.fn(),
}))

function company(overrides: Partial<Company> = {}): Company {
  return {
    id: 'company-par',
    name: 'PAR',
    acronym: null,
    document: '11.222.333/0001-44',
    tseId: null,
    policy: { status: 'ACTIVE', syncVouchers: true, sendIssuedEmail: true, syncFrom: null },
    policyRow: null,
    scopeEntry: { included: false, wholeCompany: false, syncFrom: null },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function unit(overrides: Partial<BusinessUnit> = {}): BusinessUnit {
  return {
    id: 'unit-gramado-dia',
    name: 'GRAMADO - DIA',
    companyId: 'company-par',
    address: null,
    cityText: 'Gramado',
    cityId: null,
    city: null,
    active: true,
    activatable: true,
    tseId: null,
    policy: { status: 'ACTIVE', syncVouchers: true, sendIssuedEmail: true, syncFrom: null },
    policyRow: null,
    scopeEntry: { included: false, syncFrom: null, syncFromInherited: false },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function pendingItem(overrides: Partial<StructurePendingItem> = {}): StructurePendingItem {
  return {
    reason: 'UNIT_WITHOUT_CITY',
    subject: {
      id: 'unit-gramado-noite',
      name: 'GRAMADO - NOITE',
      companyId: 'company-par',
      cityText: 'Gramado',
    },
    ...overrides,
  }
}

describe('Structure', () => {
  afterEach(() => {
    vi.mocked(listCompanies).mockReset()
    vi.mocked(listCompanyUnits).mockReset()
    vi.mocked(listStructurePending).mockReset()
  })

  it('mostra as empresas em caixas, com política e sem carregar salas antes de expandir', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)

    expect(await screen.findByText('PAR')).toBeInTheDocument()
    expect(screen.getByText('Ativa')).toBeInTheDocument()
    expect(screen.getByText('Vouchers → TSE')).toBeInTheDocument()
    expect(listCompanyUnits).not.toHaveBeenCalled()
  })

  it('expandir a empresa carrega as salas na hora, não antes', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: [unit()],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)

    fireEvent.click(await screen.findByRole('button', { name: /PAR/ }))

    expect(listCompanyUnits).toHaveBeenCalledWith('company-par', { limit: 200 })
    expect(await screen.findByText('GRAMADO - DIA')).toBeInTheDocument()
    expect(screen.getByText('Gramado')).toBeInTheDocument()
  })

  it('sala sem cidade mostra o alerta "Sem cidade"', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: [unit({ cityText: null, city: null })],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)
    fireEvent.click(await screen.findByRole('button', { name: /PAR/ }))

    expect(await screen.findByText('Sem cidade')).toBeInTheDocument()
  })

  it('busca filtra empresas pelo nome/sigla', async () => {
    const user = userEvent.setup()
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company(), company({ id: 'company-flow', name: 'FLOW', acronym: null })],
      total: 2,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)
    await screen.findByText('PAR')
    expect(screen.getByText('FLOW')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('Buscar empresa...'), 'flow')

    expect(screen.queryByText('PAR')).toBeNull()
    expect(screen.getByText('FLOW')).toBeInTheDocument()
  })

  it('Pendências: pede no máximo 100 por página (o teto da API) e lê todas; a contagem é o total', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    const unit = (n: number) =>
      pendingItem({
        subject: { id: `unit-${n}`, name: `SALA ${n}`, companyId: 'company-par', cityText: 'X' },
      })
    vi.mocked(listStructurePending).mockImplementation(async (params = {}) => {
      const offset = params.offset ?? 0
      return offset === 0
        ? { items: [unit(1), unit(2)], total: 3, limit: params.limit ?? 50, offset: 0 }
        : { items: [unit(3)], total: 3, limit: params.limit ?? 50, offset }
    })
    renderWithProviders(<Structure />)
    const tab = await screen.findByRole('button', { name: /Pendências/ })
    await waitFor(() => expect(tab).toHaveTextContent('Pendências (3)'))
    for (const [params] of vi.mocked(listStructurePending).mock.calls) {
      expect(params?.limit ?? 50).toBeLessThanOrEqual(100)
    }
  })

  it('Pendências: o número da aba é o total do servidor, e uma página fora do offset falha em vez de girar', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    // Servidor que ignora o offset: sempre a 1ª página, total 3.
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [pendingItem()],
      total: 3,
      limit: 100,
      offset: 0,
    })
    renderWithProviders(<Structure />)
    const tab = await screen.findByRole('button', { name: /Pendências/ })
    await waitFor(() =>
      expect(vi.mocked(listStructurePending).mock.calls.length).toBeGreaterThanOrEqual(2),
    )
    await new Promise((resolve) => setTimeout(resolve, 50))
    // Sem a tranca, o laço juntaria a mesma página 3 vezes e diria "(3)".
    expect(tab).not.toHaveTextContent('Pendências (')
  })

  it('aba Pendências mostra a contagem e os itens, com o botão de cidade sempre desabilitado', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [pendingItem()],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)

    const tab = await screen.findByRole('button', { name: /Pendências/ })
    await waitFor(() => expect(tab).toHaveTextContent('Pendências (1)'))
    fireEvent.click(tab)

    expect(await screen.findByText('GRAMADO - NOITE')).toBeInTheDocument()
    const confirmButton = screen.getByRole('button', { name: /Confirmar sugestão/ })
    expect(confirmButton).toBeDisabled()
  })

  it('"Ver na árvore" numa pendência volta pra aba Estrutura e expande a empresa', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [pendingItem()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: [unit()],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)
    fireEvent.click(await screen.findByRole('button', { name: /Pendências/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ver na árvore' }))

    // Voltou pra aba Estrutura e a empresa já aparece expandida (a sala carregou).
    expect(await screen.findByText('GRAMADO - DIA')).toBeInTheDocument()
  })

  it('Expandir tudo / Recolher tudo', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company(), company({ id: 'company-flow', name: 'FLOW', acronym: null })],
      total: 2,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: [unit()],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)
    await screen.findByText('PAR')

    fireEvent.click(screen.getByRole('button', { name: /Expandir tudo/ }))
    expect(await screen.findByText('GRAMADO - DIA')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Recolher tudo/ }))
    expect(screen.queryByText('GRAMADO - DIA')).toBeNull()
  })

  it('erro ao carregar empresas mostra "Tentar novamente" e refaz a busca ao clicar', async () => {
    // `mockRejectedValueOnce`, não `mockRejectedValue` (mesmo motivo do
    // Users.test.tsx): `afterEach` só zera chamadas, nunca a implementação.
    vi.mocked(listCompanies).mockRejectedValueOnce(new Error('falhou'))
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)

    expect(await screen.findByText('Não foi possível carregar as empresas.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByText('PAR')).toBeInTheDocument()
    expect(listCompanies).toHaveBeenCalledTimes(2)
  })

  it('erro ao carregar salas mostra "Tentar novamente" e refaz a busca ao clicar', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })
    // `mockRejectedValueOnce`, não `mockRejectedValue` (mesmo motivo do
    // Users.test.tsx): `afterEach` só zera chamadas, nunca a implementação.
    vi.mocked(listCompanyUnits).mockRejectedValueOnce(new Error('falhou'))
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: [unit()],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)
    fireEvent.click(await screen.findByRole('button', { name: /PAR/ }))

    expect(await screen.findByText('Não foi possível carregar as salas.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByText('GRAMADO - DIA')).toBeInTheDocument()
    expect(listCompanyUnits).toHaveBeenCalledTimes(2)
  })

  it('erro ao carregar pendências mostra "Tentar novamente" e refaz a busca ao clicar', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    // `mockRejectedValueOnce`, não `mockRejectedValue` (mesmo motivo do
    // Users.test.tsx): `afterEach` só zera chamadas, nunca a implementação.
    vi.mocked(listStructurePending).mockRejectedValueOnce(new Error('falhou'))
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [pendingItem()],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)
    fireEvent.click(await screen.findByRole('button', { name: /Pendências/ }))

    expect(await screen.findByText('Não foi possível carregar as pendências.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByText('GRAMADO - NOITE')).toBeInTheDocument()
    expect(listStructurePending).toHaveBeenCalledTimes(2)
  })

  it('lista de empresas vazia mostra "Nenhuma empresa encontrada"', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)

    expect(await screen.findByText('Nenhuma empresa encontrada.')).toBeInTheDocument()
  })

  it('empresa sem salas mostra "Nenhuma sala cadastrada" ao expandir', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)
    fireEvent.click(await screen.findByRole('button', { name: /PAR/ }))

    expect(await screen.findByText('Nenhuma sala cadastrada.')).toBeInTheDocument()
  })

  it('aba Pendências vazia mostra "Nenhuma pendência"', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)
    fireEvent.click(await screen.findByRole('button', { name: /Pendências/ }))

    expect(await screen.findByText('Nenhuma pendência.')).toBeInTheDocument()
  })

  it('pendência UNIT_ACTIVE_UNKNOWN mostra o texto, sem botão de confirmar', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company()],
      total: 1,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listStructurePending).mockResolvedValue({
      items: [
        pendingItem({
          reason: 'UNIT_ACTIVE_UNKNOWN',
          subject: {
            id: 'unit-sem-decisao',
            name: 'SALA SEM DECISAO',
            companyId: 'company-par',
            cityText: null,
          },
        }),
      ],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderWithProviders(<Structure />)
    fireEvent.click(await screen.findByRole('button', { name: /Pendências/ }))

    expect(await screen.findByText('SALA SEM DECISAO')).toBeInTheDocument()
    expect(screen.getByText('Ninguém decidiu ainda se esta sala está ativa.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Confirmar sugestão/ })).toBeNull()
  })
})
