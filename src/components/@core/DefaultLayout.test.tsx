import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DefaultLayout } from './DefaultLayout'
import { ThemeProvider } from '../../providers/ThemeProvider'

vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({
    user: null,
    isPagana: false,
    hasPermission: () => false,
    hasAnyPermission: () => false,
    hasAllPermissions: () => false,
    hasCapability: () => false,
    canViewMonetaryTotals: false,
    can: () => true,
    isPermissionsCatalogLoading: false,
    hasPermissionsCatalogError: false,
    retryPermissionsCatalog: () => {},
  }),
}))

vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: null, logout: vi.fn() }),
}))

function renderLayout() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<DefaultLayout />}>
              <Route index element={<div>Conteúdo</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  )
}

// Tema em localStorage (modo privado, cota esgotada, etc.) não pode derrubar
// o layout inteiro: getItem/setItem ficam sempre em try/catch.
describe('DefaultLayout: tema com localStorage indisponível', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.documentElement.classList.remove('dark')
  })

  it('getItem lançando: cai para o tema do sistema (claro) sem quebrar a página', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('indisponível')
    })

    renderLayout()

    expect(screen.getByText('Conteúdo')).toBeInTheDocument()
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('setItem lançando: trocar o tema pelo menu de conta não quebra a página', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('indisponível')
    })
    const user = userEvent.setup()

    renderLayout()
    await user.click(screen.getByRole('button', { name: 'Menu da conta' }))
    const menu = screen.getByRole('menu', { name: 'Menu da conta' })
    await user.click(within(menu).getByRole('menuitem', { name: /Tema escuro/ }))

    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(screen.getByText('Conteúdo')).toBeInTheDocument()
  })
})
