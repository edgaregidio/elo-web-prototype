import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MainRoutes } from './routes'
import { SidebarLeft } from './components/@core/SidebarLeft'
import { paganaUser, renderWithProviders } from './test/renderWithProviders'

describe('RBAC routes', () => {
  it('encaminha conta sem permissões para uma tela neutra, sem loop', async () => {
    renderWithProviders(<MainRoutes />, { user: paganaUser({ pagana: false, permissions: [] }) })
    expect(
      await screen.findByRole('heading', { name: 'Sem acesso à plataforma' }),
    ).toBeInTheDocument()
  })
  it('oculta Vouchers do menu sem as permissões exigidas pela rota', () => {
    renderWithProviders(
      <SidebarLeft
        isOpen={false}
        isRetracted={false}
        toggleMobile={() => {}}
        toggleRetract={() => {}}
      />,
      { user: paganaUser({ pagana: false, permissions: ['canManageUsers'] }) },
    )
    expect(screen.queryByText('Vouchers')).not.toBeInTheDocument()
    expect(screen.getByText('Usuários')).toBeInTheDocument()
  })
})
