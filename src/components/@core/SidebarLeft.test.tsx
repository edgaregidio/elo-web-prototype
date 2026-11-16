import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestQueryClient } from '../../test/renderWithProviders'
import { QueryClientProvider } from '@tanstack/react-query'
import { SidebarLeft } from './SidebarLeft'
import { listExceptions } from '../../features/exceptions/api/exceptions-api'

vi.mock('../../features/exceptions/api/exceptions-api', () => ({
  listExceptions: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 1, offset: 0 })),
}))

const ADMIN_FLAGS = [
  'canManageUsers',
  'canManageMasterData',
  'canViewMonthlyHistory',
  'canReadQrCodeAndCode',
  'canValidateVouchers',
  'canReviewStatements',
  'canViewPartnerStatementPage',
]

let currentFlags: string[] = ADMIN_FLAGS

const usePermissionCalls = vi.hoisted(() => ({ count: 0 }))

vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => {
    usePermissionCalls.count += 1
    return {
      user: null,
      isPagana: false,
      hasPermission: () => false,
      hasAnyPermission: () => false,
      hasAllPermissions: () => false,
      hasCapability: () => false,
      canViewMonetaryTotals: false,
      can: function can(requirement: unknown): boolean {
        const flags = currentFlags
        if (typeof requirement === 'string') return flags.includes(requirement)
        if (requirement && typeof requirement === 'object' && 'anyOf' in requirement) {
          return (requirement as { anyOf: unknown[] }).anyOf.some(can)
        }
        if (requirement && typeof requirement === 'object' && 'any' in requirement) {
          return (requirement as { any: string[] }).any.some((f) => flags.includes(f))
        }
        if (requirement && typeof requirement === 'object' && 'all' in requirement) {
          return (requirement as { all: string[] }).all.every((f) => flags.includes(f))
        }
        return false
      },
      isPermissionsCatalogLoading: false,
      hasPermissionsCatalogError: false,
      retryPermissionsCatalog: () => {},
    }
  },
}))

// O contexto de trabalho validado (o provider de verdade vive no
// DefaultLayout): os links do menu leem daqui, nunca da query crua.
const workContext = vi.hoisted(() => ({
  value: {
    companyId: null as string | null,
    companyExplicit: false,
    period: null as string | null,
    unitIds: [] as string[],
  },
}))
vi.mock('../../features/context/use-work-context', () => ({
  useWorkContext: () => workContext.value,
}))

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname}</div>
}

function NavigateButton({ to }: { to: string }) {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(to)}>
      {`navegar para ${to}`}
    </button>
  )
}

function renderSidebar({
  path = '/',
  isOpen = false,
  isRetracted = false,
  toggleMobile = vi.fn(),
  toggleRetract = vi.fn(),
}: Partial<{
  path: string
  isOpen: boolean
  isRetracted: boolean
  toggleMobile: () => void
  toggleRetract: () => void
}> = {}) {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <SidebarLeft
          isOpen={isOpen}
          isRetracted={isRetracted}
          toggleMobile={toggleMobile}
          toggleRetract={toggleRetract}
        />
        <Routes>
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  currentFlags = ADMIN_FLAGS
  workContext.value = { companyId: null, companyExplicit: false, period: null, unitIds: [] }
  usePermissionCalls.count = 0
})

describe('SidebarLeft', () => {
  it('mostra as áreas visíveis na ordem do menu para um Administrativo', () => {
    renderSidebar({ path: '/' })

    const nav = screen.getByRole('navigation', { name: 'Menu principal' })
    const navText = nav.textContent ?? ''
    const order = ['Início', 'Vouchers', 'Brindes', 'Parceiros', 'Relatórios', 'Administração'].map(
      (label) => navText.indexOf(label),
    )

    expect(order.every((index) => index !== -1)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('usePermission é lido uma vez pelo SidebarLeft, não uma vez por folha do menu', () => {
    renderSidebar({ path: '/' })

    const leafCount = screen.getAllByRole('link').length
    expect(leafCount).toBeGreaterThan(1)
    expect(usePermissionCalls.count).toBe(1)
  })

  it('grupo que contém a rota atual começa aberto e os demais fechados; clicar alterna', async () => {
    const user = userEvent.setup()
    renderSidebar({ path: '/vouchers' })

    expect(screen.getByRole('button', { name: /Vouchers/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(screen.getByRole('button', { name: /Brindes/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(screen.getByRole('button', { name: /Parceiros/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(screen.getByRole('button', { name: /Administração/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    )

    await user.click(screen.getByRole('button', { name: /Brindes/ }))

    expect(screen.getByRole('button', { name: /Brindes/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('/parceiros/abc ativa o item "Parceiros" com aria-current="page"', () => {
    renderSidebar({ path: '/parceiros/abc' })

    expect(screen.getByRole('link', { name: 'Parceiros', current: 'page' })).toBeInTheDocument()
  })

  it('/ ativa só "Início"', () => {
    renderSidebar({ path: '/' })

    const current = screen.getByRole('link', { current: 'page' })
    expect(current).toHaveTextContent('Início')
  })

  it('/brindes/casais não ativa "Início"', () => {
    renderSidebar({ path: '/brindes/casais' })

    expect(screen.getByRole('link', { name: 'Início' })).not.toHaveAttribute('aria-current')
  })

  it('navegar de /vouchers para /brindes/casais dentro da mesma sidebar abre o grupo Brindes', async () => {
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/vouchers']}>
          <SidebarLeft
            isOpen={false}
            isRetracted={false}
            toggleMobile={vi.fn()}
            toggleRetract={vi.fn()}
          />
          <NavigateButton to="/brindes/casais" />
          <Routes>
            <Route path="*" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(screen.getByRole('button', { name: /Brindes/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    )

    await user.click(screen.getByRole('button', { name: /navegar para \/brindes\/casais/ }))

    expect(screen.getByTestId('location')).toHaveTextContent('/brindes/casais')
    expect(screen.getByRole('button', { name: /Brindes/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('PP-108: com Administração fechado, o contador de exceções abertas sobe para o cabeçalho', async () => {
    currentFlags = [...ADMIN_FLAGS, 'canAdjudicateExceptions']
    vi.mocked(listExceptions).mockResolvedValueOnce({ items: [], total: 7, limit: 1, offset: 0 })
    const user = userEvent.setup()
    const { container } = renderSidebar({ path: '/' })

    const header = screen.getByRole('button', { name: /Administração/ })
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(await screen.findByText('7')).toBeInTheDocument()
    expect(container.querySelector('[data-slot="group-badge"]')).toHaveTextContent('7')

    await user.click(header)
    expect(container.querySelector('[data-slot="group-badge"]')).toBeNull()
  })

  it('não existe botão "Sair" na sidebar', () => {
    renderSidebar({ path: '/' })

    expect(screen.queryByRole('button', { name: /sair/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/sair/i)).not.toBeInTheDocument()
  })

  it('clicar num item navega e fecha a sidebar mobile', async () => {
    const user = userEvent.setup()
    const toggleMobile = vi.fn()
    renderSidebar({ path: '/', isOpen: true, toggleMobile })

    await user.click(screen.getByRole('link', { name: 'Relatórios' }))

    expect(screen.getByTestId('location')).toHaveTextContent('/relatorios')
    expect(toggleMobile).toHaveBeenCalledTimes(1)
  })

  it('retraído: clicar no cabeçalho do grupo expande a sidebar e abre o grupo', async () => {
    const user = userEvent.setup()
    const toggleRetract = vi.fn()
    renderSidebar({ path: '/', isRetracted: true, toggleRetract })

    await user.click(screen.getByRole('button', { name: /Brindes/ }))

    expect(toggleRetract).toHaveBeenCalledTimes(1)
  })

  // `isRetracted` é estado só de desktop (o botão que o alterna some no
  // mobile), mas não é resetado ao encolher a viewport. Retração escondia o
  // grupo inteiro (chevron + filhos) em qualquer largura; a classe deve ser
  // `lg:`-scoped para que o drawer mobile continue mostrando os filhos de um
  // grupo aberto mesmo com `isRetracted=true`.
  it('com a empresa c2 validada no contexto, os links do menu carregam ?empresa=c2 (PP-98)', () => {
    workContext.value = { companyId: 'c2', companyExplicit: true, period: null, unitIds: [] }
    renderSidebar({ path: '/vouchers?empresa=c2' })

    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/?empresa=c2')
    expect(screen.getByRole('link', { name: 'Relatórios' })).toHaveAttribute(
      'href',
      '/relatorios?empresa=c2',
    )
    expect(screen.getByRole('link', { name: 'Vouchers' })).toHaveAttribute(
      'href',
      '/vouchers?empresa=c2',
    )
  })

  // Review do #86: a empresa que veio só do padrão (1 vínculo) ou da
  // guardada não vai nos links — na volta ela viraria "escolha da sessão".
  it('empresa que não é escolha desta sessão não vai para os links', () => {
    workContext.value = { companyId: 'c2', companyExplicit: false, period: null, unitIds: [] }
    renderSidebar({ path: '/vouchers' })

    // O Início filtra por empresa desde a PP-106: como /financeiro, leva a empresa.
    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/?empresa=c2')
    expect(screen.getByRole('link', { name: 'Vouchers' })).toHaveAttribute('href', '/vouchers')
  })

  it('sem empresa no contexto, os links do menu não ganham a query', () => {
    renderSidebar({ path: '/' })

    expect(screen.getByRole('link', { name: 'Relatórios' })).toHaveAttribute('href', '/relatorios')
  })

  // Achado da revisão da PR #86: a sidebar repassava o ?empresa cru — ainda
  // não validado, ou já recusado pelo provider.
  it('?empresa na URL que o contexto não validou não vai para os links', () => {
    renderSidebar({ path: '/vouchers?empresa=c-recusada' })

    expect(screen.getByRole('link', { name: 'Relatórios' })).toHaveAttribute('href', '/relatorios')
  })

  it('cada link leva só o contexto que a tela filtra (Vouchers: período; Relatórios: empresa e sala; Início: tudo)', () => {
    workContext.value = {
      companyId: 'c2',
      companyExplicit: true,
      period: '2026-03',
      unitIds: ['u-1'],
    }
    renderSidebar({ path: '/vouchers?empresa=c2&periodo=2026-03' })

    // PP-106: Relatórios tem o próprio intervalo (`?de=&ate=`), não o período do cabeçalho.
    expect(screen.getByRole('link', { name: 'Relatórios' })).toHaveAttribute(
      'href',
      '/relatorios?empresa=c2&sala=u-1',
    )
    expect(screen.getByRole('link', { name: 'Vouchers' })).toHaveAttribute(
      'href',
      '/vouchers?empresa=c2&periodo=2026-03',
    )
    // Início segue empresa, sala e período (PP-106 AC1), para quem vê os números.
    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute(
      'href',
      '/?empresa=c2&periodo=2026-03&sala=u-1',
    )
  })

  it('Início só leva o período para quem tem número no Início (o resto do Início o ignora)', () => {
    currentFlags = ADMIN_FLAGS.filter((flag) => flag !== 'canViewMonthlyHistory')
    workContext.value = { companyId: 'c2', companyExplicit: true, period: '2026-03', unitIds: [] }
    renderSidebar({ path: '/vouchers?empresa=c2&periodo=2026-03' })

    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/?empresa=c2')
  })

  it('retraído + drawer mobile: grupo aberto continua mostrando seus filhos', () => {
    renderSidebar({ path: '/vouchers', isOpen: true, isRetracted: true })

    const group = screen.getByRole('button', { name: /Vouchers/ })
    expect(group).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'Vouchers' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Consultar' })).toBeInTheDocument()
  })
  it('os botões de ícone têm nome acessível e o de recolher expõe o estado', async () => {
    const user = userEvent.setup()
    const toggleRetract = vi.fn()
    const { unmount } = renderSidebar({ path: '/', toggleRetract })

    const collapse = screen.getByRole('button', { name: 'Recolher menu', hidden: true })
    expect(collapse).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Fechar menu', hidden: true })).toBeInTheDocument()
    await user.click(collapse)
    expect(toggleRetract).toHaveBeenCalledTimes(1)
    unmount()

    renderSidebar({ path: '/', isRetracted: true })
    const expand = screen.getByRole('button', { name: 'Expandir menu', hidden: true })
    expect(expand).toHaveAttribute('aria-expanded', 'false')
  })

  it('itens e cabeçalhos de grupo mostram anel de foco visível no teclado', () => {
    renderSidebar({ path: '/relatorios' })

    expect(screen.getByRole('link', { name: 'Início' }).className).toContain('focus-visible:ring-2')
    expect(screen.getByRole('button', { name: /Brindes/ }).className).toContain(
      'focus-visible:ring-2',
    )
  })
})
