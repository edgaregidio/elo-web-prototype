import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../test/renderWithProviders'
import { UserMenu } from './UserMenu'

function render(user = paganaUser({ name: 'Maria Silva', email: 'maria@exemplo.test' })) {
  return renderWithProviders(
    <Routes>
      <Route
        path="/"
        element={
          <UserMenu>
            <span>gatilho</span>
          </UserMenu>
        }
      />
      <Route path="/meu-painel" element={<p>painel</p>} />
      <Route path="/meu-painel/seguranca" element={<p>seguranca</p>} />
      <Route path="/login" element={<p>login</p>} />
    </Routes>,
    { user },
  )
}

afterEach(() => vi.clearAllMocks())

describe('UserMenu', () => {
  it('abre ao clicar no gatilho, com cabeçalho de nome/e-mail/perfil', async () => {
    render()
    await userEvent.click(screen.getByText('gatilho'))
    expect(screen.getByText('Maria Silva')).toBeInTheDocument()
    expect(screen.getByText('maria@exemplo.test')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Meu painel/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Segurança/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Sair/ })).toBeInTheDocument()
  })

  it('fecha com Esc', async () => {
    render()
    await userEvent.click(screen.getByText('gatilho'))
    expect(screen.getByRole('menuitem', { name: /Sair/ })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('menuitem', { name: /Sair/ })).not.toBeInTheDocument(),
    )
  })

  it('navega por seta e Enter ativa o item focado', async () => {
    render()
    await userEvent.click(screen.getByText('gatilho'))
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(await screen.findByText('seguranca')).toBeInTheDocument()
  })

  it('"Meu painel" navega para /meu-painel', async () => {
    render()
    await userEvent.click(screen.getByText('gatilho'))
    await userEvent.click(screen.getByRole('menuitem', { name: /Meu painel/ }))
    expect(await screen.findByText('painel')).toBeInTheDocument()
  })

  it('"Sair" abre a confirmação, e confirmar desloga e vai pro login', async () => {
    render()
    await userEvent.click(screen.getByText('gatilho'))
    await userEvent.click(screen.getByRole('menuitem', { name: /Sair/ }))
    expect(screen.getByRole('heading', { name: 'Deseja realmente sair?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sim, encerrar sessão' }))
    expect(await screen.findByText('login')).toBeInTheDocument()
  })

  it('cancelar a confirmação de saída não navega', async () => {
    render()
    await userEvent.click(screen.getByText('gatilho'))
    await userEvent.click(screen.getByRole('menuitem', { name: /Sair/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(
      screen.queryByRole('heading', { name: 'Deseja realmente sair?' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('login')).not.toBeInTheDocument()
  })
})
