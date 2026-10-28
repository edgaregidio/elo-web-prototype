import { describe, expect, it } from 'vitest'
import { formatVoucherValue } from './voucher-value'

describe('formatVoucherValue', () => {
  it('cortesia com valor 0 mostra "Cortesia"', () => {
    expect(formatVoucherValue({ valueCents: 0, quantitativeReference: true })).toBe('Cortesia')
  })

  it('valor 0 sem cortesia mostra R$ 0,00', () => {
    expect(formatVoucherValue({ valueCents: 0, quantitativeReference: false })).toMatch(/R\$\s0,00/)
  })

  it('campo ausente é voucher comum, formatado em pt-BR a partir dos centavos', () => {
    expect(formatVoucherValue({ valueCents: 123456 })).toMatch(/R\$\s1\.234,56/)
  })
})
