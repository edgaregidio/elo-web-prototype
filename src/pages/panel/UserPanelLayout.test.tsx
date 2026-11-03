import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { paganaUser, renderWithProviders } from '../../test/renderWithProviders'
import { UserPanelLayout } from './UserPanelLayout'

function render(path = '/meu-painel') {
  return renderWithProviders(
    <Routes>
      <Route path="/meu-painel" element={<UserPanelLayout />}>
        <Route index element={<p>visão geral</p>} />
        <Route path="seguranca" element={<p>segurança</p>} />
        <Route path="dados" element={<p>dados</p>} />
        <Route path="avatar" element={<p>avatar</p>} />
        <Route path="aparencia" element={<p>aparência</p>} />
      </Route>
    </Routes>,
    { user: paganaUser(), initialEntries: [path] },
  )
}

describe('UserPanelLayout', () => {
  it('índice mostra Visão geral, com a aba ativa', async () => {
    render()
    expect(await screen.findByText('visão geral')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Visão geral/ })).toHaveClass('bg-primary')
  })

  it('navega para Segurança pelo link da seção', async () => {
    render()
    await screen.findByText('visão geral')
    await userEvent.click(screen.getByRole('link', { name: /Segurança/ }))
    expect(await screen.findByText('segurança')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Segurança/ })).toHaveClass('bg-primary')
  })

  it.each([
    ['Dados pessoais', 'dados'],
    ['Avatar', 'avatar'],
    ['Aparência', 'aparência'],
  ])('a seção %s (PP-747/PP-736/PP-749) é link e abre o seu conteúdo', async (label, conteudo) => {
    render()
    await screen.findByText('visão geral')
    await userEvent.click(screen.getByRole('link', { name: new RegExp(label) }))
    expect(await screen.findByText(conteudo)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: new RegExp(label) })).toHaveClass('bg-primary')
  })

  it('seções futuras aparecem desativadas, sem link', () => {
    render()
    for (const label of ['Notificações']) {
      const el = screen.getByText(label)
      expect(el.tagName).not.toBe('A')
      expect(el).toHaveAttribute('aria-disabled', 'true')
    }
  })
})
