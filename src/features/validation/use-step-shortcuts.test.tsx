import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useStepShortcuts } from './use-step-shortcuts'

const settle = () => new Promise((resolve) => setTimeout(resolve, 120))

function Step({ onEnter }: { onEnter: () => void }) {
  useStepShortcuts({ onEnter, onEscape: () => {}, enabled: true })
  return <button onClick={onEnter}>Confirmar entrega</button>
}

describe('useStepShortcuts', () => {
  it('Enter isolado dispara a ação principal', async () => {
    const onEnter = vi.fn()
    render(<Step onEnter={onEnter} />)
    await settle()
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onEnter).toHaveBeenCalledTimes(1)
  })

  it('Enter colado numa rajada da pistola é descartado, mesmo com o foco no botão', async () => {
    const onEnter = vi.fn()
    render(<Step onEnter={onEnter} />)
    await settle()
    const button = screen.getByRole('button', { name: 'Confirmar entrega' })
    button.focus()
    fireEvent.keyDown(button, { key: 'A' })
    const notPrevented = fireEvent.keyDown(button, { key: 'Enter' })
    // preventDefault no keydown é o que impede o clique nativo do botão focado.
    expect(notPrevented).toBe(false)
    expect(onEnter).not.toHaveBeenCalled()
  })

  it('Enter logo após a etapa abrir (CRLF duplo da leitura) é descartado', () => {
    const onEnter = vi.fn()
    render(<Step onEnter={onEnter} />)
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onEnter).not.toHaveBeenCalled()
  })

  it('re-render com closure novo não reinicia a janela e chama o handler mais recente', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = render(<Step onEnter={first} />)
    await settle()
    rerender(<Step onEnter={second} />)
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})
