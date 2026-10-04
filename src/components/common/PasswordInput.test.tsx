import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PasswordInput } from './PasswordInput'

describe('PasswordInput', () => {
  it('alterna a visibilidade e mantém autocomplete e corretor desligado', () => {
    render(<PasswordInput aria-label="Senha" autoComplete="new-password" />)
    const input = screen.getByLabelText('Senha')
    expect(input).toHaveAttribute('type', 'password')
    expect(input).toHaveAttribute('autocomplete', 'new-password')
    expect(input).toHaveAttribute('spellcheck', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    expect(input).toHaveAttribute('type', 'text')
    expect(input).toHaveAttribute('spellcheck', 'false')
    expect(screen.getByRole('button', { name: 'Ocultar senha' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('visibilidade controlada: segue a prop e avisa a mudança', () => {
    const onVisibleChange = vi.fn()
    render(
      <PasswordInput
        aria-label="Senha"
        autoComplete="current-password"
        visible
        onVisibleChange={onVisibleChange}
      />,
    )
    expect(screen.getByLabelText('Senha')).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }))
    expect(onVisibleChange).toHaveBeenCalledWith(false)
    expect(screen.getByLabelText('Senha')).toHaveAttribute('type', 'text')
  })
})
