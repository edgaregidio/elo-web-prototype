import { useRef, useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Dialog } from './Dialog'

const actions = (
  <>
    <button type="button">Primeiro</button>
    <button type="button">Último</button>
  </>
)

describe('Dialog', () => {
  it('expõe role=dialog rotulado pelo título e leva o foco para dentro dele', async () => {
    render(
      <Dialog title="Meu diálogo" actions={actions} onClose={vi.fn()}>
        Conteúdo
      </Dialog>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Meu diálogo' })
    expect(dialog).toHaveTextContent('Conteúdo')
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement))
  })

  it('prende o Tab dentro do diálogo', async () => {
    const user = userEvent.setup()
    render(
      <>
        <button type="button">Atrás do modal</button>
        <Dialog title="t" actions={actions} onClose={vi.fn()}>
          x
        </Dialog>
      </>,
    )
    const dialog = screen.getByRole('dialog')
    const first = screen.getByRole('button', { name: 'Primeiro' })
    const last = screen.getByRole('button', { name: 'Último' })
    await waitFor(() => expect(dialog).toHaveFocus())
    await user.tab()
    expect(first).toHaveFocus()
    await user.tab()
    expect(last).toHaveFocus()
    await user.tab()
    expect(first).toHaveFocus()
    await user.tab({ shift: true })
    expect(last).toHaveFocus()
  })

  it('Esc e clique fora fecham só se dismissible', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { rerender } = render(
      <Dialog title="t" actions={actions} onClose={onClose}>
        x
      </Dialog>,
    )
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())
    await user.keyboard('{Escape}')
    await user.click(screen.getByTestId('dialog-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(2)

    onClose.mockClear()
    rerender(
      <Dialog title="t" actions={actions} onClose={onClose} dismissible={false}>
        x
      </Dialog>,
    )
    await user.keyboard('{Escape}')
    await user.click(screen.getByTestId('dialog-backdrop'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('devolve o foco ao gatilho ao fechar', async () => {
    const user = userEvent.setup()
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
    await user.click(trigger)
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('gatilho desabilitado ao fechar: o foco vai para o fallback, não para o body', async () => {
    const user = userEvent.setup()
    function Host() {
      const [open, setOpen] = useState(false)
      const [locked, setLocked] = useState(false)
      const heading = useRef<HTMLHeadingElement>(null)
      return (
        <>
          <h2 ref={heading} tabIndex={-1}>
            Bloco
          </h2>
          <button type="button" disabled={locked} onClick={() => setOpen(true)}>
            Abrir
          </button>
          {open && (
            <Dialog
              title="t"
              returnFocusFallback={heading}
              actions={
                <button
                  type="button"
                  onClick={() => {
                    setLocked(true)
                    setOpen(false)
                  }}
                >
                  Recusado
                </button>
              }
              onClose={() => setOpen(false)}
            >
              x
            </Dialog>
          )}
        </>
      )
    }
    render(<Host />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await user.click(await screen.findByRole('button', { name: 'Recusado' }))

    expect(screen.getByRole('button', { name: 'Abrir' })).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Bloco' })).toHaveFocus())
  })

  it('fechar um diálogo abrindo outro: o fallback não rouba o foco do novo', async () => {
    const user = userEvent.setup()
    function Host() {
      const [step, setStep] = useState<'none' | 'first' | 'second'>('none')
      const heading = useRef<HTMLHeadingElement>(null)
      return (
        <>
          <h2 ref={heading} tabIndex={-1}>
            Bloco
          </h2>
          <button type="button" disabled={step !== 'none'} onClick={() => setStep('first')}>
            Abrir
          </button>
          {step === 'first' && (
            <Dialog
              title="primeiro"
              returnFocusFallback={heading}
              actions={
                <button type="button" onClick={() => setStep('second')}>
                  Seguir
                </button>
              }
              onClose={() => setStep('none')}
            >
              x
            </Dialog>
          )}
          {step === 'second' && (
            <Dialog
              title="segundo"
              actions={<button type="button">Ok</button>}
              onClose={() => setStep('none')}
            >
              y
            </Dialog>
          )}
        </>
      )
    }
    render(<Host />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await user.click(await screen.findByRole('button', { name: 'Seguir' }))
    await screen.findByRole('dialog', { name: 'segundo' })
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 20)))
    expect(screen.getByRole('heading', { name: 'Bloco', hidden: true })).not.toHaveFocus()
  })

  it('não descartável: Esc não tira o foco do modal', async () => {
    const user = userEvent.setup()
    render(
      <Dialog title="t" actions={actions} onClose={vi.fn()} dismissible={false}>
        x
      </Dialog>,
    )
    const first = screen.getByRole('button', { name: 'Primeiro' })
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())
    await user.tab()
    expect(first).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(first).toHaveFocus()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
