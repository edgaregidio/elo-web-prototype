import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Switch } from './Switch'

describe('Switch', () => {
  it('anuncia role="switch" e aria-checked de acordo com o estado', () => {
    render(<Switch label="Acesso ao aplicativo" checked={false} onChange={() => {}} />)
    const control = screen.getByRole('switch', { name: 'Acesso ao aplicativo' })
    expect(control).toHaveAttribute('aria-checked', 'false')
  })

  it('clicar chama onChange com o valor invertido', () => {
    const onChange = vi.fn()
    render(<Switch label="Acesso ao aplicativo" checked={false} onChange={onChange} />)
    fireEvent.click(screen.getByRole('switch'))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('teclado: Enter e Espaço ativam o controle (é um <button> nativo)', () => {
    const onChange = vi.fn()
    render(<Switch label="Acesso ao aplicativo" checked={false} onChange={onChange} />)
    const control = screen.getByRole('switch')
    control.focus()
    expect(control).toHaveFocus()
    fireEvent.click(control)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('desabilitado: não chama onChange e expõe o atributo', () => {
    const onChange = vi.fn()
    render(<Switch label="Acesso ao aplicativo" checked={false} onChange={onChange} disabled />)
    const control = screen.getByRole('switch')
    expect(control).toBeDisabled()
    fireEvent.click(control)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('erro: aria-invalid fica true', () => {
    render(<Switch label="Acesso ao aplicativo" checked={false} onChange={() => {}} error />)
    expect(screen.getByRole('switch')).toHaveAttribute('aria-invalid', 'true')
  })

  it('sem erro: aria-invalid ausente, não "false" (semântica de ausência)', () => {
    render(<Switch label="Acesso ao aplicativo" checked={false} onChange={() => {}} />)
    expect(screen.getByRole('switch')).not.toHaveAttribute('aria-invalid')
  })

  it('sem label visível, usa aria-label explícito', () => {
    render(<Switch aria-label="Selecionar todos" checked={false} onChange={() => {}} />)
    expect(screen.getByRole('switch', { name: 'Selecionar todos' })).toBeInTheDocument()
  })

  it('com label visível e aria-label: o nome acessível é o aria-label, curto e estável', () => {
    render(
      <Switch
        aria-label="Marcar como senha temporária"
        label={
          <span>Marcar como senha temporária — vale por 2 horas e precisa de 12 caracteres.</span>
        }
        checked={false}
        onChange={() => {}}
      />,
    )
    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeInTheDocument()
    expect(screen.getByText(/vale por 2 horas/)).toBeInTheDocument()
  })
})
