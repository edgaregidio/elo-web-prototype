import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/renderWithProviders'
import type { Membership, User } from '../auth/types/auth.types'
import { listCompanies, listCompanyUnits } from '../companies/api/companies-api'
import { ContextBar } from './ContextBar'
import { currentPeriod } from './current-period'
import { WorkContextProvider } from './WorkContextProvider'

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

function renderContextBar(u: User | null, route = '/vouchers') {
  return renderWithProviders(
    <WorkContextProvider>
      <ContextBar />
    </WorkContextProvider>,
    { user: u, route },
  )
}

beforeEach(() => {
  vi.mocked(listCompanies).mockReset()
  vi.mocked(listCompanyUnits).mockReset()
})

afterEach(() => {
  localStorage.clear()
})

describe('ContextBar — seletor de empresa', () => {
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
    renderContextBar(user({ pagana: true, memberships: [] }))

    const trigger = await screen.findByRole('button', { name: 'Empresa' })
    await contextUser.click(trigger)

    expect(await screen.findByRole('option', { name: 'Todas as empresas' })).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: 'Alfa' })).toBeInTheDocument()
  })
})

describe('ContextBar — seletor de sala', () => {
  it('aparece desabilitado com "Filtro de sala em breve" onde a tela não suporta sala', () => {
    // '/vouchers' hoje só suporta período (PP-105 acrescenta sala depois).
    renderContextBar(user({ memberships: [PAR, SUL] }), '/vouchers')

    const sala = screen.getByRole('button', { name: 'Filtro de sala em breve' })
    expect(sala).toBeDisabled()
  })

  // Residual do re-review da PR3 (PP-98): a 360 px os três seletores
  // empilhados vazavam do cabeçalho h-20. O aviso (que não filtra nada) some
  // abaixo de sm — `hidden sm:inline-flex`, SEM o `inline-flex` base, que no
  // Tailwind v4 venceria o `hidden` (o jsdom não aplica CSS, então o teste
  // trava o conjunto de classes).
  it('o aviso "Filtro de sala em breve" some abaixo de sm e volta em sm+', () => {
    renderContextBar(user({ memberships: [PAR, SUL] }), '/vouchers')

    const sala = screen.getByRole('button', { name: 'Filtro de sala em breve' })
    expect(sala).toHaveClass('hidden', 'sm:inline-flex')
    expect(sala).not.toHaveClass('inline-flex')
  })
})

describe('ContextBar — cabeçalho a 360 px (residual PR3)', () => {
  it('seletor de empresa trunca numa linha dentro do slot (min-w-0/max-w-full + truncate)', () => {
    renderContextBar(user({ memberships: [PAR, SUL] }), '/vouchers')

    const empresa = screen.getByRole('button', { name: 'Empresa' })
    expect(empresa).toHaveClass('max-w-full', 'px-2', 'sm:px-3')
    expect(empresa).not.toHaveClass('px-3')
    expect(empresa.parentElement).toHaveClass('min-w-0', 'max-w-full')
    expect(empresa.querySelector('.truncate')).toHaveClass('min-w-0')
  })

  it('período fica compacto abaixo de sm: padding menor e ícone só em sm+', () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers')

    const label = screen.getByLabelText('Período').closest('label') as HTMLElement
    expect(label).toHaveClass('px-2', 'sm:px-3', 'max-w-full')
    expect(label).not.toHaveClass('px-3')
    expect(label.querySelector('svg')).toHaveClass('hidden', 'sm:block')
  })
})

describe('ContextBar — seletor de período', () => {
  it('habilitado em /vouchers', () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers')

    expect(screen.getByLabelText('Período')).not.toBeDisabled()
  })

  it('ausente em telas sem suporte a período (ex.: parceiros)', () => {
    renderContextBar(user({ memberships: [PAR] }), '/parceiros')

    expect(screen.queryByLabelText('Período')).not.toBeInTheDocument()
  })

  // I3 (decisão do dono, PP-98 PR3): o resumo Administrativo do Início usa o
  // período do contexto ou o mês atual, então o cabeçalho mostra o seletor
  // em "/" — com o mês atual por padrão, como em Relatórios.
  it('no Início ("/") mostra o período, com o mês atual por padrão', () => {
    renderContextBar(user({ memberships: [PAR] }), '/')

    expect(screen.getByLabelText('Período')).toHaveValue(currentPeriod())
  })

  it('"/" casa só a raiz exata: /usuarios continua sem período', () => {
    renderContextBar(user({ memberships: [PAR] }), '/usuarios')

    expect(screen.queryByLabelText('Período')).not.toBeInTheDocument()
  })

  it('mudar o campo chama setPeriod e reflete de volta no valor exibido', async () => {
    renderContextBar(user({ memberships: [PAR] }), '/vouchers')

    const input = screen.getByLabelText('Período')
    fireEvent.change(input, { target: { value: '2026-09' } })

    await waitFor(() => expect(input).toHaveValue('2026-09'))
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
