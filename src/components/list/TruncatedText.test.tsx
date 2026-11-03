import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TruncatedText } from './TruncatedText'

describe('TruncatedText', () => {
  it('mostra o texto e o título completo para o hover', () => {
    render(<TruncatedText value="Churrascaria Boi na Brasa Premium Resort" />)
    const el = screen.getByText('Churrascaria Boi na Brasa Premium Resort')
    expect(el).toHaveAttribute('title', 'Churrascaria Boi na Brasa Premium Resort')
    expect(el).toHaveClass('truncate')
  })

  it('texto vazio não renderiza nada (nem um span vazio com title vazio)', () => {
    const { container } = render(<TruncatedText value="" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('aceita um max-width customizado', () => {
    render(<TruncatedText value="x" maxWidthClass="max-w-[80px]" />)
    expect(screen.getByText('x')).toHaveClass('max-w-[80px]')
  })
})
