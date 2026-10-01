import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Dialog } from './Dialog'

const actions = (
  <>
    <button type="button">Primeiro</button>
    <button type="button">Último</button>
  </>
)

describe('Dialog', () => {
  it('expõe role=dialog com o título e foca o primeiro elemento focável', () => {
    render(
      <Dialog title="Meu diálogo" actions={actions} onClose={vi.fn()}>
        Conteúdo
      </Dialog>,
    )
    expect(screen.getByRole('dialog', { name: 'Meu diálogo' })).toHaveTextContent('Conteúdo')
    expect(screen.getByRole('button', { name: 'Primeiro' })).toHaveFocus()
  })

  it('prende o Tab dentro do diálogo', () => {
    render(
      <Dialog title="t" actions={actions} onClose={vi.fn()}>
        x
      </Dialog>,
    )
    const first = screen.getByRole('button', { name: 'Primeiro' })
    const last = screen.getByRole('button', { name: 'Último' })
    last.focus()
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(first).toHaveFocus()
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()
  })

  it('sem nada focável (botões desabilitados), foca o painel e o Tab não vaza', () => {
    render(
      <>
        <button type="button">Atrás do modal</button>
        <Dialog
          title="t"
          actions={
            <>
              <button type="button" disabled>
                Cancelar
              </button>
              <button type="button" disabled>
                Gerar
              </button>
            </>
          }
          onClose={vi.fn()}
        >
          x
        </Dialog>
      </>,
    )
    const panel = screen.getByRole('dialog')
    expect(panel).toHaveFocus()
    expect(fireEvent.keyDown(panel, { key: 'Tab' })).toBe(false)
    expect(panel).toHaveFocus()
  })

  it('botões desabilitados com o diálogo aberto (foco saiu do painel): Tab volta ao painel', () => {
    function Host({ pending }: { pending: boolean }) {
      return (
        <>
          <button type="button">Atrás do modal</button>
          <Dialog
            title="t"
            actions={
              <button type="button" disabled={pending}>
                Gerar
              </button>
            }
            onClose={vi.fn()}
          >
            x
          </Dialog>
        </>
      )
    }
    const { rerender } = render(<Host pending={false} />)
    expect(screen.getByRole('button', { name: 'Gerar' })).toHaveFocus()
    rerender(<Host pending />)
    // No navegador, o botão focado que fica desabilitado perde o foco (vai
    // para o body) — o jsdom não reproduz isso; simula o foco fora do painel.
    const outside = screen.getByRole('button', { name: 'Atrás do modal' })
    outside.focus()

    expect(fireEvent.keyDown(outside, { key: 'Tab' })).toBe(false)
    expect(screen.getByRole('dialog')).toHaveFocus()
  })

  it('pula input desabilitado e considera select/textarea focáveis', () => {
    render(
      <Dialog
        title="t"
        actions={<button type="button">Ok</button>}
        onClose={vi.fn()}
      >
        <input aria-label="desabilitado" disabled />
        <textarea aria-label="nota" />
        <select aria-label="opção">
          <option>a</option>
        </select>
      </Dialog>,
    )
    const textarea = screen.getByRole('textbox', { name: 'nota' })
    const ok = screen.getByRole('button', { name: 'Ok' })
    expect(textarea).toHaveFocus()
    ok.focus()
    fireEvent.keyDown(ok, { key: 'Tab' })
    expect(textarea).toHaveFocus()
    fireEvent.keyDown(textarea, { key: 'Tab', shiftKey: true })
    expect(ok).toHaveFocus()
  })

  it('Esc e backdrop fecham só se dismissible', () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <Dialog title="t" actions={actions} onClose={onClose}>
        x
      </Dialog>,
    )
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByTestId('dialog-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(2)

    onClose.mockClear()
    rerender(
      <Dialog title="t" actions={actions} onClose={onClose} dismissible={false}>
        x
      </Dialog>,
    )
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByTestId('dialog-backdrop'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('devolve o foco ao gatilho ao fechar', () => {
    function Host() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Abrir
          </button>
          {open && (
            <Dialog title="t" actions={actions} onClose={() => setOpen(false)}>
              x
            </Dialog>
          )}
        </>
      )
    }
    render(<Host />)
    const trigger = screen.getByRole('button', { name: 'Abrir' })
    trigger.focus()
    fireEvent.click(trigger)
    expect(screen.getByRole('button', { name: 'Primeiro' })).toHaveFocus()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger).toHaveFocus()
  })
})
