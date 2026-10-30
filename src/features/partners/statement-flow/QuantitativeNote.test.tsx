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
    expect(container.textContent).toBe('12 (+ 1 quantitativo)')
  })

  it('Q = 0: nada', () => {
    const { container } = render(<QuantitativeNote count={0} />)
    expect(container.textContent).toBe('')
  })
})
