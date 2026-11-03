import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Navbar } from './Navbar'
import { WorkContextProvider } from '../../features/context/WorkContextProvider'
import type { User } from '../../features/auth/types/auth.types'
import { PERMISSION_FLAGS } from '../../features/auth/permissions/permissions.catalog'
import type { RemotePermissionDefinition } from '../../features/auth/permissions/permission-requirement'
import { queryKeys } from '../../lib/query/query-keys'

function userWithName(name: string): User {
  return {
    id: 'user-1',
    tenant: 'gav',
    establishmentId: null,
    permissions: [],
    name,
    role: 'Administradora',
  }
}

const mockLogout = vi.fn()
let mockUser: User | null = userWithName('Maria Souza')

vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: mockUser, logout: mockLogout }),
}))

// O sino (PP-91) consulta a caixa: nada de rede num teste do cabeçalho.
vi.mock('../../features/notifications/api/notifications-api', () => ({
  listNotifications: vi.fn(() =>
    Promise.resolve({ items: [], total: 0, limit: 10, offset: 0, unreadCount: 0 }),
  ),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}))

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname}</div>
}

function renderNavbar({
  theme = 'light',
  toggleTheme = vi.fn(),
  toggleMobile = vi.fn(),
  route = '/vouchers',
}: Partial<{
  theme: string
  toggleTheme: () => void
  toggleMobile: () => void
  route: string
}> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
      mutations: { retry: false },
    },
  })
  // O GlobalSearch do cabeçalho (PP-98) chama `usePermission().can(...)`, que
  // depende do catálogo de permissões; pré-carregado aqui para o teste não
  // bater rede de verdade.
  queryClient.setQueryData<RemotePermissionDefinition[]>(
    queryKeys.permissions.list(),
    PERMISSION_FLAGS.map((name) => ({
      name,
      scope: 'gav',
      channel: 'web',
      exposesMonetaryTotals: false,
      description: '',
    })),
  )
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        {/* O Navbar de verdade sempre vive dentro do WorkContextProvider
            (`DefaultLayout`) — o `ContextBar` no slot de contexto precisa
            dele (PP-98). */}
        <WorkContextProvider>
          <Navbar toggleMobile={toggleMobile} theme={theme} toggleTheme={toggleTheme} />
        </WorkContextProvider>
        <Routes>
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function openAccountMenu() {
  const user = userEvent.setup()
  const trigger = screen.getByRole('button', { name: 'Menu da conta' })
  trigger.focus()
  await user.keyboard('{Enter}')
  return { user, trigger }
}

describe('Navbar', () => {
  beforeEach(() => {
    mockLogout.mockClear()
    mockUser = userWithName('Maria Souza')
  })

  it('não tem input de busca decorativo', () => {
    renderNavbar()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('não tem imagem de ui-avatars.com (vazaria o nome a terceiro)', () => {
    renderNavbar()
    const images = screen.queryAllByRole('img')
    for (const img of images) {
      expect(img.getAttribute('src') ?? '').not.toContain('ui-avatars')
    }
  })

  it('reserva um slot vazio para contexto (PR 2) e busca global (PR 3)', () => {
    const { container } = renderNavbar()
    expect(container.querySelector('[data-slot="context"]')).toBeInTheDocument()
  })

  // I2 (PP-98 PR3): no celular, a busca expandida ocupa a linha do cabeçalho
  // e o ContextBar se esconde (em vez de ser espremido a 0 px) até ela
  // recolher. Em sm+ nada muda (`sm:block`).
  it('busca expandida no celular esconde o ContextBar; recolher mostra de novo', async () => {
    const user = userEvent.setup()
    const { container } = renderNavbar()
    const context = container.querySelector('[data-slot="context"]') as HTMLElement
    const search = container.querySelector('[data-slot="search"]') as HTMLElement
    expect(context).not.toHaveClass('hidden')

    await user.click(screen.getByRole('button', { name: 'Buscar' }))

    expect(search).toHaveAttribute('data-expanded', 'true')
    expect(context).toHaveClass('hidden', 'sm:block')
    expect(search).toHaveClass('flex-1')

    await user.keyboard('{Escape}')

    expect(search).toHaveAttribute('data-expanded', 'false')
    expect(context).not.toHaveClass('hidden')
    expect(search).not.toHaveClass('flex-1')
  })

  // Residual do re-review da PR3: espaçamento menor só abaixo de sm, para o
  // contexto caber ao lado da busca a 360 px; sm+ mantém o de antes.
  it('espaçamento do cabeçalho é compacto abaixo de sm e o de sempre em sm+', () => {
    const { container } = renderNavbar()
    const nav = container.querySelector('nav') as HTMLElement
    expect(nav).toHaveClass('px-4', 'sm:px-6', 'md:px-10', 'gap-2', 'sm:gap-3')
    expect(nav).not.toHaveClass('px-6')
  })

  it('"Atualizar dados da tela" continua', () => {
    renderNavbar()
    expect(screen.getByTitle('Atualizar dados da tela')).toBeInTheDocument()
  })

  // PP-91: o sino não é decorativo — tem nome acessível com o contador e
  // abre um painel de verdade, entre o "Atualizar" e o menu da conta.
  it('o sino é real: nome acessível com o contador e abre o painel', async () => {
    mockUser = { ...userWithName('Maria Souza'), notifications: { unreadCount: 2 } }
    renderNavbar()
    const user = userEvent.setup()

    const bell = screen.getByRole('button', { name: 'Notificações, 2 não lidas' })
    const refresh = screen.getByTitle('Atualizar dados da tela')
    const account = screen.getByRole('button', { name: 'Menu da conta' })
    expect(refresh.compareDocumentPosition(bell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(bell.compareDocumentPosition(account) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await user.click(bell)
    expect(await screen.findByRole('dialog', { name: 'Notificações' })).toBeInTheDocument()
  })

  describe('iniciais do avatar', () => {
    it('duas palavras usa a inicial das duas primeiras: "Maria Souza" → "MS"', () => {
      mockUser = userWithName('Maria Souza')
      renderNavbar()
      expect(screen.getByRole('button', { name: 'Menu da conta' })).toHaveTextContent('MS')
    })

    it('uma palavra usa só a sua inicial: "ana" → "A"', () => {
      mockUser = userWithName('ana')
      renderNavbar()
      expect(screen.getByRole('button', { name: 'Menu da conta' })).toHaveTextContent('A')
    })

    it('nome em branco cai para "U"', () => {
      mockUser = userWithName('   ')
      renderNavbar()
      expect(screen.getByRole('button', { name: 'Menu da conta' })).toHaveTextContent('U')
    })
  })

  describe('menu de conta', () => {
    it('abre com Enter e tem "Tema escuro" (tema claro) chamando toggleTheme', async () => {
      const toggleTheme = vi.fn()
      renderNavbar({ theme: 'light', toggleTheme })
      const { user } = await openAccountMenu()

      const menu = screen.getByRole('menu', { name: 'Menu da conta' })
      const themeItem = within(menu).getByRole('menuitem', { name: /Tema escuro/ })
      await user.click(themeItem)

      expect(toggleTheme).toHaveBeenCalledTimes(1)
    })

    it('mostra "Tema claro" quando o tema atual é escuro', async () => {
      renderNavbar({ theme: 'dark' })
      await openAccountMenu()
      const menu = screen.getByRole('menu', { name: 'Menu da conta' })
      expect(within(menu).getByRole('menuitem', { name: /Tema claro/ })).toBeInTheDocument()
    })

    it('Escape fecha o menu e devolve o foco ao botão', async () => {
      renderNavbar()
      const { user, trigger } = await openAccountMenu()

      expect(screen.getByRole('menu', { name: 'Menu da conta' })).toBeInTheDocument()
      await user.keyboard('{Escape}')

      expect(screen.queryByRole('menu', { name: 'Menu da conta' })).not.toBeInTheDocument()
      expect(trigger).toHaveFocus()
    })

    it('clicar fora fecha o menu', async () => {
      renderNavbar()
      const { user } = await openAccountMenu()

      expect(screen.getByRole('menu', { name: 'Menu da conta' })).toBeInTheDocument()
      await user.click(document.body)

      expect(screen.queryByRole('menu', { name: 'Menu da conta' })).not.toBeInTheDocument()
    })

    it('"Sair" abre a confirmação e "Sim, encerrar sessão" chama logout e navega para /login', async () => {
      renderNavbar()
      const { user } = await openAccountMenu()

      const menu = screen.getByRole('menu', { name: 'Menu da conta' })
      await user.click(within(menu).getByRole('menuitem', { name: 'Sair' }))

      expect(screen.getByText('Deseja realmente sair?')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Sim, encerrar sessão' }))

      expect(mockLogout).toHaveBeenCalledTimes(1)
      expect(await screen.findByTestId('location')).toHaveTextContent('/login')
    })

    it('ArrowDown/ArrowUp movem o foco entre os itens do menu, com wrap-around', async () => {
      renderNavbar()
      const { user } = await openAccountMenu()

      const menu = screen.getByRole('menu', { name: 'Menu da conta' })
      const [themeItem, accountItem, notificationsItem, logoutItem] =
        within(menu).getAllByRole('menuitem')

      expect(themeItem).toHaveFocus()

      await user.keyboard('{ArrowDown}')
      expect(accountItem).toHaveFocus()

      await user.keyboard('{ArrowDown}')
      expect(notificationsItem).toHaveFocus()

      await user.keyboard('{ArrowDown}')
      expect(logoutItem).toHaveFocus()

      await user.keyboard('{ArrowDown}')
      expect(themeItem).toHaveFocus()

      await user.keyboard('{ArrowUp}')
      expect(logoutItem).toHaveFocus()
    })

    it('"Notificações" leva a /notificacoes (PP-91)', async () => {
      renderNavbar()
      const { user } = await openAccountMenu()

      const menu = screen.getByRole('menu', { name: 'Menu da conta' })
      await user.click(within(menu).getByRole('menuitem', { name: 'Notificações' }))

      expect(await screen.findByTestId('location')).toHaveTextContent('/notificacoes')
    })

    it('Tab fecha o menu', async () => {
      renderNavbar()
      const { user } = await openAccountMenu()

      expect(screen.getByRole('menu', { name: 'Menu da conta' })).toBeInTheDocument()
      await user.keyboard('{Tab}')

      expect(screen.queryByRole('menu', { name: 'Menu da conta' })).not.toBeInTheDocument()
    })

    it('"Cancelar" fecha a confirmação sem encerrar a sessão', async () => {
      renderNavbar()
      const { user } = await openAccountMenu()
      const menu = screen.getByRole('menu', { name: 'Menu da conta' })
      await user.click(within(menu).getByRole('menuitem', { name: 'Sair' }))

      await user.click(screen.getByRole('button', { name: 'Cancelar' }))

      expect(screen.queryByText('Deseja realmente sair?')).not.toBeInTheDocument()
      expect(mockLogout).not.toHaveBeenCalled()
    })
  })

  it('PP-749: "Alternar tema" chama toggleTheme, com o ícone do tema que vai entrar', async () => {
    const toggleTheme = vi.fn()
    const user = userEvent.setup()
    const { unmount } = renderNavbar({ theme: 'light', toggleTheme })
    await user.click(screen.getByRole('button', { name: 'Alternar tema' }))
    expect(toggleTheme).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Alternar tema' })).toHaveAttribute(
      'title',
      'Tema escuro',
    )
    unmount()

    renderNavbar({ theme: 'dark' })
    expect(screen.getByRole('button', { name: 'Alternar tema' })).toHaveAttribute(
      'title',
      'Tema claro',
    )
  })
})
