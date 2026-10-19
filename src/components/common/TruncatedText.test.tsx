import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TruncatedText } from './TruncatedText'

describe('TruncatedText (PP-468)', () => {
  it('renderiza o valor truncado com o texto completo no title', () => {
    render(<TruncatedText value="Um nome bem comprido que deveria truncar na tela" />)
    const el = screen.getByText('Um nome bem comprido que deveria truncar na tela')
    expect(el).toHaveAttribute('title', 'Um nome bem comprido que deveria truncar na tela')
    expect(el).toHaveClass('truncate')
  })

  it('aceita uma largura máxima customizada', () => {
    render(<TruncatedText value="x" maxWidthClass="max-w-[120px]" />)
    expect(screen.getByText('x')).toHaveClass('max-w-[120px]')
  })
})
