import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StatusBadge } from './StatusBadge'

describe('StatusBadge', () => {
  it('renders the label and applies the tone class', () => {
    render(<StatusBadge tone="green" label="Disponível" />)
    const badge = screen.getByText('Disponível')
    expect(badge).toBeInTheDocument()
    expect(badge.className).toContain('text-green-600')
  })

  it('o tom quantitative usa o token próprio, não uma cor de status', () => {
    render(<StatusBadge tone="quantitative" label="Referência quantitativa" />)
    const badge = screen.getByText('Referência quantitativa')
    expect(badge.className).toContain('text-quantitative')
    expect(badge.className).not.toMatch(/green|amber|red|slate/)
  })

  it('a dica é a descrição acessível do selo e aparece no foco pelo teclado', () => {
    render(<StatusBadge tone="quantitative" label="Referência quantitativa" hint="Sem valor" />)
    const badge = screen.getByText('Referência quantitativa')
    expect(badge).toHaveAttribute('tabindex', '0')
    expect(badge).toHaveAccessibleDescription('Sem valor')
    expect(badge).not.toHaveAttribute('aria-label')
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip).toHaveTextContent('Sem valor')
    expect(tooltip.className).toContain('group-focus-within:opacity-100')
    expect(tooltip.className).toContain('group-hover:opacity-100')
  })

  it('sem dica, nada de dica nem foco', () => {
    render(<StatusBadge tone="green" label="Disponível" />)
    const badge = screen.getByText('Disponível')
    expect(badge).not.toHaveAttribute('title')
    expect(badge).not.toHaveAttribute('tabindex')
    expect(badge).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
