import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { QuantitativeBadge, QUANTITATIVE_HINT } from './QuantitativeBadge'
import { ValueHiddenBadge } from './ValueHiddenBadge'
import { VoucherValue } from './VoucherValue'

describe('QuantitativeBadge', () => {
  it('mostra o texto e a explicação', () => {
    render(<QuantitativeBadge />)
    const badge = screen.getByText('Referência quantitativa')
    expect(badge).toHaveAccessibleDescription(QUANTITATIVE_HINT)
    expect(QUANTITATIVE_HINT).toBe('Brinde sem valor financeiro; não entra no total a pagar')
  })
})

describe('VoucherValue', () => {
  it('quantitativo: "—" com o selo e nenhum "R$ 0,00"', () => {
    const { container } = render(
      <VoucherValue voucher={{ quantitativeReference: true, valueSnapshotCents: 0 }} />,
    )
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText('Referência quantitativa')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/R\$/)
  })

  it('com valor: reais e sem selo', () => {
    render(<VoucherValue voucher={{ valueSnapshotCents: 15000 }} />)
    expect(screen.getByText(/R\$\s*150,00/)).toBeInTheDocument()
    expect(screen.queryByText('Referência quantitativa')).not.toBeInTheDocument()
  })
})

describe('ValueHiddenBadge', () => {
  it('mostra o texto e a explicação', () => {
    render(<ValueHiddenBadge />)
    const badge = screen.getByText('Valor oculto ao cliente')
    expect(badge).toHaveAccessibleDescription('O casal ou a empresa não vê este valor no voucher')
  })
})
