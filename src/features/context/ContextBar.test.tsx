import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/renderWithProviders'
import type { Membership, User } from '../auth/types/auth.types'
import { listCompanies, listCompanyUnits } from '../companies/api/companies-api'
import { ContextBar } from './ContextBar'
import { currentPeriod } from './current-period'
import { WorkContextProvider } from './WorkContextProvider'

// Nenhuma tela filtra por empresa até a PP-105 (`supports.company` é sempre
// `false`): os testes do seletor interativo ligam o suporte aqui.
const support = vi.hoisted(() => ({ company: false }))
vi.mock('./context-support', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./context-support')>()
  return {
    ...actual,
    contextSupportFor: (pathname: string) => {
      const real = actual.contextSupportFor(pathname)
      return support.company ? { ...real, company: true } : real
    },
  }
})

vi.mock('../companies/api/companies-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../companies/api/companies-api')>()
  return { ...actual, listCompanies: vi.fn(), listCompanyUnits: vi.fn() }
})

const PAR: Membership = {
  company: { id: 'c-par', name: 'PORTO ALTO RESORT' },
  allUnits: false,
  units: [{ id: 'u-1', name: 'Sala Centro' }],
}
const SUL: Membership = {
  company: { id: 'c-sul', name: 'GAV SUL' },
  allUnits: true,
  units: [],
}

/** Pagana sem vínculo, com a permissão que `GET /companies` exige. */
function paganaSemVinculo(overrides: Partial<User> = {}): User {
  return user({
    pagana: true,
    memberships: [],
    permissions: ['canViewCompanyStructure'],
    ...overrides,
  })
}

function user(overrides: Partial<User> = {}): User {
  return {
    id: 'u1',
    tenant: 'gav',
    establishmentId: null,
    permissions: [],
    pagana: false,
    memberships: [PAR],
    ...overrides,
  }
}

function establishmentUser(): User {
  return {
    id: 'u-estab',
    tenant: 'gav',
    establishmentId: 'est-1',
    establishment: { id: 'est-1', name: 'LAGOA DO PARAISO' },
    permissions: [],
  }
}

function SearchProbe() {
  return <output data-testid="search">{useLocation().search}</output>
}

const urlParams = () => new URLSearchParams(screen.getByTestId('search').textContent ?? '')

function renderContextBar(u: User | null, route = '/vouchers') {
  return renderWithProviders(
    <WorkContextProvider>
      <ContextBar />
      <SearchProbe />
    </WorkContextProvider>,
    { user: u, initialEntries: [route] },
  )
}

beforeEach(() => {
  support.company = false
  vi.mocked(listCompanies).mockReset()
  vi.mocked(listCompanyUnits).mockReset()
})

afterEach(() => {
  localStorage.clear()
})

describe('ContextBar — seletor de empresa', () => {
  beforeEach(() => {
    support.company = true
  })

  it("'choice' (mais de um vínculo) mostra o Listbox Empresa com as opções", async () => {
    const contextUser = userEvent.setup()
    renderContextBar(user({ memberships: [PAR, SUL] }))

    const trigger = screen.getByRole('button', { name: 'Empresa' })
    await contextUser.click(trigger)

    expect(await screen.findByRole('option', { name: 'PORTO ALTO RESORT' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'GAV SUL' })).toBeInTheDocument()
  })

  it("'fixed' (1 vínculo só) não mostra o Listbox, só o nome da empresa", () => {
    renderContextBar(user({ memberships: [PAR] }))

    expect(screen.queryByRole('button', { name: 'Empresa' })).not.toBeInTheDocument()
    expect(screen.getByText('PORTO ALTO RESORT')).toBeInTheDocument()
  })

  it("'establishment' não mostra seletor nem nome de empresa", () => {
    renderContextBar(establishmentUser())

    expect(screen.queryByRole('button', { name: 'Empresa' })).not.toBeInTheDocument()
    expect(screen.queryByText('PORTO ALTO RESORT')).not.toBeInTheDocument()
  })

  it('\'all-allowed\' (Pagana sem vínculo) tem "Todas as empresas" nas opções', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [{ id: 'c-a', name: 'Alfa' } as never],
      total: 1,
      limit: 200,
      offset: 0,
    })
    const contextUser = userEvent.setup()
    renderContextBar(paganaSemVinculo())

    const trigger = await screen.findByRole('button', { name: 'Empresa' })
    await contextUser.click(trigger)

    expect(await screen.findByRole('option', { name: 'Todas as empresas' })).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: 'Alfa' })).toBeInTheDocument()
  })
})

describe('ContextBar — seletor de empresa onde a tela não filtra por empresa', () => {
  it('mostra a empresa atual, mas desabilitado ("em breve"), sem abrir opções', () => {
    renderContextBar(user({ memberships: [PAR, SUL] }), '/vouchers?empresa=c-sul')

    const trigger = screen.getByRole('button', { name: 'Empresa' })
    expect(trigger).toBeDisabled()
    expect(trigger).toHaveAttribute('title', 'Filtro de empresa em breve')
    expect(trigger).toHaveTextContent('GAV SUL')
  })
})

describe('ContextBar — seletor de empresa sem catálogo', () => {
  it('Pagana sem vínculo e sem canViewCompanyStructure: só "Todas as empresas", sem seletor', () => {
    renderContextBar(paganaSemVinculo({ permissions: [] }))

    expect(screen.queryByRole('button', { name: 'Empresa' })).not.toBeInTheDocument()
    expect(screen.getByText('Todas as empresas')).toBeInTheDocument()
    expect(listCompanies).not.toHaveBeenCalled()
  })
})

describe('ContextBar — seletor de sala', () => {
  it('aparece desabilitado com "Filtro de sala em breve" onde a tela não suporta sala', () => {
    // '/vouchers' hoje só suporta período (PP-105 acrescenta sala depois).
    renderContextBar(user({ memberships: [PAR, SUL] }), '/vouchers')

    const sala = screen.getByRole('button', { name: 'Filtro de sala em breve' })
    expect(sala).toBeDisabled()
  })
})

describe('ContextBar — seletor de período', () => {
  it('habilitado em /vouchers', () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers')

    expect(screen.getByLabelText('Período')).not.toBeDisabled()
  })

  it('ausente em telas sem suporte a período (ex.: início)', () => {
    renderContextBar(user({ memberships: [PAR] }), '/')

    expect(screen.queryByLabelText('Período')).not.toBeInTheDocument()
  })

  it('mudar o campo e sair dele aplica o período na URL e reflete no valor exibido', async () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers')

    const input = screen.getByLabelText('Período')
    fireEvent.change(input, { target: { value: '2026-09' } })
    expect(urlParams().has('periodo')).toBe(false)
    fireEvent.blur(input)

    await waitFor(() => expect(urlParams().get('periodo')).toBe('2026-09'))
    expect(input).toHaveValue('2026-09')
  })

  // Achado da revisão da PR #86: digitando o ano, o campo passa por 0002,
  // 0020, 0202 antes de 2026 — cada valor intermediário navegava e consultava.
  it('anos intermediários da digitação não navegam; Enter aplica o valor final', async () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers?periodo=2025-01&page=3')

    const input = screen.getByLabelText('Período')
    for (const value of ['0002-03', '0020-03', '0202-03', '2026-03']) {
      fireEvent.change(input, { target: { value } })
    }
    expect(urlParams().get('periodo')).toBe('2025-01')
    expect(urlParams().get('page')).toBe('3')

    fireEvent.keyDown(input, { key: 'Enter' })

    await waitFor(() => expect(urlParams().get('periodo')).toBe('2026-03'))
    expect(urlParams().has('page')).toBe(false)
  })

  // Review do #86: no Chrome/Edge, escolher o mês no calendário nativo só
  // dispara `change` — o foco volta ao campo e não há blur.
  it('um mês escolhido no calendário (change sem blur) aplica sozinho depois de uma pausa curta', async () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers?periodo=2025-01')

    const input = screen.getByLabelText('Período')
    fireEvent.change(input, { target: { value: '2026-04' } })
    expect(urlParams().get('periodo')).toBe('2025-01')

    await waitFor(() => expect(urlParams().get('periodo')).toBe('2026-04'))
  })

  it('um ano no meio da digitação nunca aplica sozinho', async () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers?periodo=2025-01')

    const input = screen.getByLabelText('Período')
    fireEvent.change(input, { target: { value: '0202-03' } })
    await new Promise((resolve) => setTimeout(resolve, 600))

    expect(urlParams().get('periodo')).toBe('2025-01')
  })

  it('ano implausível ao sair do campo não navega e volta ao período em vigor', async () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers?periodo=2025-01')

    const input = screen.getByLabelText('Período')
    fireEvent.change(input, { target: { value: '0202-03' } })
    fireEvent.blur(input)

    await waitFor(() => expect(input).toHaveValue('2025-01'))
    expect(urlParams().get('periodo')).toBe('2025-01')
  })

  it('em /relatorios, um rascunho vazio não volta o campo para o mês atual antes de sair dele', () => {
    renderContextBar(user({ memberships: [PAR] }), '/relatorios?periodo=2025-01')

    const input = screen.getByLabelText('Período')
    fireEvent.change(input, { target: { value: '' } })

    expect(input).toHaveValue('')
    expect(urlParams().get('periodo')).toBe('2025-01')
  })

  it('apagar o campo inteiro e sair dele limpa o período', async () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers?periodo=2025-01')

    const input = screen.getByLabelText('Período')
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)

    await waitFor(() => expect(urlParams().has('periodo')).toBe(false))
    expect(input).toHaveValue('')
  })

  // T7 (achado da revisão da PR2): em /vouchers, sem período o campo fica
  // vazio (nenhum mês em especial está sendo mostrado). Em /relatorios, o
  // resumo sempre é de um mês — o atual, por padrão — e o campo vazio dava a
  // entender que nada estava filtrado. Mostra o mês atual sem escrevê-lo na
  // URL: só ao usuário escolher um período é que `?periodo=` aparece.
  it('em /relatorios sem ?periodo=, mostra o mês atual no campo sem escrevê-lo na URL', () => {
    renderContextBar(user({ memberships: [PAR] }), '/relatorios')

    const input = screen.getByLabelText('Período')
    expect(input).toHaveValue(currentPeriod())
  })

  it('em /vouchers sem ?periodo=, o campo fica vazio (não finge um mês)', () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers')

    const input = screen.getByLabelText('Período')
    expect(input).toHaveValue('')
  })
})
