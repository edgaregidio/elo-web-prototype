import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLeaveGuard } from './use-leave-guard'

function GuardedScreen({ active }: { active: boolean }) {
  useLeaveGuard(active)
  return (
    <>
      <h1>Tela A</h1>
      <Link to="/b">Ir para B</Link>
    </>
  )
}

function renderGuarded(active: boolean) {
  const router = createMemoryRouter(
    [
      { path: '/a', element: <GuardedScreen active={active} /> },
      { path: '/b', element: <h1>Tela B</h1> },
    ],
    { initialEntries: ['/a'] },
  )
  render(<RouterProvider router={router} />)
}

describe('useLeaveGuard', () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    confirmSpy = vi.spyOn(window, 'confirm')
  })

  afterEach(() => {
    confirmSpy.mockRestore()
  })

  it('inativo: navega para outra rota sem perguntar nada', () => {
    renderGuarded(false)
    fireEvent.click(screen.getByRole('link', { name: 'Ir para B' }))
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Tela B' })).toBeInTheDocument()
  })

  it('ativo e a confirmação é recusada: a navegação não acontece, a tela segue a mesma', () => {
    confirmSpy.mockReturnValue(false)
    renderGuarded(true)
    fireEvent.click(screen.getByRole('link', { name: 'Ir para B' }))
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'Tela A' })).toBeInTheDocument()
  })

  it('ativo e a confirmação é aceita: a navegação segue normalmente', () => {
    confirmSpy.mockReturnValue(true)
    renderGuarded(true)
    fireEvent.click(screen.getByRole('link', { name: 'Ir para B' }))
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'Tela B' })).toBeInTheDocument()
  })

  it('ativo: fechar/recarregar a aba pede confirmação do navegador (beforeunload)', () => {
    renderGuarded(true)
    const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    const preventDefault = vi.spyOn(event, 'preventDefault')
    window.dispatchEvent(event)
    expect(preventDefault).toHaveBeenCalled()
  })

  it('inativo: fechar/recarregar a aba não pede nada', () => {
    renderGuarded(false)
    const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    const preventDefault = vi.spyOn(event, 'preventDefault')
    window.dispatchEvent(event)
    expect(preventDefault).not.toHaveBeenCalled()
  })
})
