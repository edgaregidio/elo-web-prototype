import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DefaultLayout } from '../../../components/@core/DefaultLayout'

const state = vi.hoisted(() => ({ partner: true, name: 'Restaurante Mar' as string | undefined }))

vi.mock('../../auth/permissions/use-partner-area', () => ({
  usePartnerArea: () => state.partner,
}))
vi.mock('../../auth/hooks/use-permission', () => ({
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
vi.mock('../../auth/context/use-auth', () => ({
  useAuth: () => ({
    user: state.name ? { establishment: { id: 'e1', name: state.name } } : null,
    logout: vi.fn(),
  }),
}))

vi.mock('../../notifications/api/notifications-api', () => ({
  listNotifications: vi.fn(async () => ({
    items: [],
    total: 0,
    limit: 10,
    offset: 0,
    unreadCount: 0,
  })),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}))

const mounts = vi.hoisted(() => ({ count: 0 }))
function Page() {
  useEffect(() => {
    mounts.count += 1
  }, [])
  return <input aria-label="Leitura do QR" />
}

function tree() {
  const client = new QueryClient()
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/parceiro/validar']}>
        <Routes>
          <Route path="/" element={<DefaultLayout />}>
            <Route path="parceiro/validar" element={<Page />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('PartnerShell (PP-557)', () => {
  beforeEach(() => {
    state.partner = true
    state.name = 'Restaurante Mar'
    mounts.count = 0
  })

  it('renderiza menu, cabeçalho com o nome do estabelecimento e o conteúdo', () => {
    render(tree())
    expect(screen.getByRole('navigation', { name: 'Menu do parceiro' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toHaveTextContent('Restaurante Mar')
    expect(screen.getByLabelText('Leitura do QR')).toBeInTheDocument()
  })

  it('sem nome (usuário do token), o cabeçalho cai no genérico', () => {
    state.name = undefined
    render(tree())
    expect(screen.getByRole('banner')).toHaveTextContent('Área do parceiro')
  })

  it('todo botão tem nome acessível (sem controles mortos)', () => {
    render(tree())
    for (const button of screen.getAllByRole('button', { hidden: true })) {
      expect(button).toHaveAccessibleName()
    }
  })

  it('gaveta: abre pelo botão do cabeçalho, prende o foco, Esc fecha e devolve o foco', async () => {
    const user = userEvent.setup()
    render(tree())
    const open = screen.getByRole('button', { name: 'Abrir menu' })
    expect(open).toHaveAttribute('aria-expanded', 'false')

    await user.click(open)
    const drawer = screen.getByRole('dialog', { name: 'Menu do parceiro' })
    expect(open).toHaveAttribute('aria-expanded', 'true')
    expect(within(drawer).getByRole('button', { name: 'Fechar menu' })).toHaveFocus()

    await user.tab({ shift: true })
    expect(drawer).toContainElement(document.activeElement as HTMLElement)

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(open).toHaveFocus()
  })

  it('fechada, a gaveta sai da ordem de Tab (invisible) no celular', () => {
    render(tree())
    expect(document.querySelector('aside')).toHaveClass('invisible', 'md:visible')
  })

  it('alternar entre menu da central e shell não remonta a página', () => {
    const { rerender } = render(tree())
    expect(mounts.count).toBe(1)
    state.partner = false
    rerender(tree())
    state.partner = true
    rerender(tree())
    expect(mounts.count).toBe(1)
  })

  it('PP-749: o cabeçalho do parceiro tem o botão "Alternar tema"', () => {
    state.partner = true
    render(tree())
    const header = screen.getByRole('banner')
    expect(within(header).getByRole('button', { name: 'Alternar tema' })).toBeInTheDocument()
  })

  it('PP-625: o cabeçalho do parceiro tem o sino de notificações', () => {
    state.partner = true
    render(tree())
    const header = screen.getByRole('banner')
    expect(within(header).getByRole('button', { name: /^Notificações/ })).toBeInTheDocument()
  })
})
