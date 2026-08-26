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
})
