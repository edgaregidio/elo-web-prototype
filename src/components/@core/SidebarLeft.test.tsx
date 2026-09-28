import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SidebarLeft } from './SidebarLeft'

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

vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({
    user: null,
    isPagana: false,
    hasPermission: () => false,
    hasAnyPermission: () => false,
    hasAllPermissions: () => false,
    hasCapability: () => false,
    canViewMonetaryTotals: false,
    can: (requirement: unknown) => {
      const flags = currentFlags
      if (typeof requirement === 'string') return flags.includes(requirement)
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
  }),
}))

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname}</div>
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
    </MemoryRouter>,
  )
}

beforeEach(() => {
  currentFlags = ADMIN_FLAGS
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

    expect(screen.getByRole('button', { name: /Brindes/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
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
})
