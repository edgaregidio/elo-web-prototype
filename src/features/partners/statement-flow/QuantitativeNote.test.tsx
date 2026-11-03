import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { QuantitativeNote } from './QuantitativeNote'

describe('QuantitativeNote', () => {
  it('ao lado de um número, é lida como parêntese (review da PR #140)', () => {
    const { container } = render(
      <span>
        12
        <QuantitativeNote count={1} />
      </span>,
    )
    // Uma frase só para o leitor de tela; o texto visível fica fora dele.
    const srOnly = container.querySelector('.sr-only')
    expect(srOnly?.textContent).toBe(' (+ 1 quantitativo)')
    expect(container.querySelectorAll('.sr-only')).toHaveLength(1)
    const visible = Array.from(container.querySelectorAll('span')).find(
      (el) => el.getAttribute('aria-hidden') === 'true',
    )
    expect(visible?.textContent).toBe('+ 1 quantitativo')
  })

  it('Q = 0: nada', () => {
    const { container } = render(<QuantitativeNote count={0} />)
    expect(container.textContent).toBe('')
  })
})
