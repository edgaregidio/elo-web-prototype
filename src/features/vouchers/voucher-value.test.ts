import { describe, expect, it } from 'vitest'
import {
  formatQuantitativeCount,
  formatVoucherValue,
  isQuantitativeBenefit,
  isQuantitativeVoucher,
  formatPartnerVoucherValue,
} from './voucher-value'

describe('isQuantitativeVoucher', () => {
  it('é quantitativo só com quantitativeReference: true', () => {
    expect(isQuantitativeVoucher({ quantitativeReference: true })).toBe(true)
    expect(isQuantitativeVoucher({ quantitativeReference: false })).toBe(false)
  })

  it('sem o campo (API anterior ao PP-94) vale "com valor"', () => {
    expect(isQuantitativeVoucher({})).toBe(false)
  })
})

describe('isQuantitativeBenefit', () => {
  it('segue a mesma regra do voucher', () => {
    expect(isQuantitativeBenefit({ quantitativeReference: true })).toBe(true)
    expect(isQuantitativeBenefit({ quantitativeReference: false })).toBe(false)
    expect(isQuantitativeBenefit({})).toBe(false)
  })
})

describe('formatVoucherValue', () => {
  it('quantitativo vira "—" e nunca "R$ 0,00"', () => {
    const value = formatVoucherValue({ quantitativeReference: true, valueSnapshotCents: 0 })
    expect(value).toBe('—')
    expect(value).not.toMatch(/R\$/)
  })

  it('voucher com valor sai em reais', () => {
    expect(formatVoucherValue({ valueSnapshotCents: 15000 })).toMatch(/R\$\s*150,00/)
  })

  it('sem o campo, um valor zero continua em reais, como antes do PP-94', () => {
    expect(formatVoucherValue({ valueSnapshotCents: 0 })).toMatch(/R\$\s*0,00/)
  })
})

describe('formatQuantitativeCount', () => {
  it('formata a contagem em pt-BR, como as contagens ao lado (review da PR #140)', () => {
    expect(formatQuantitativeCount(1500)).toBe('1.500 quantitativos')
  })

  it('zero ou negativo não tem texto', () => {
    expect(formatQuantitativeCount(0)).toBeNull()
    expect(formatQuantitativeCount(-1)).toBeNull()
  })

  it('um fica no singular', () => {
    expect(formatQuantitativeCount(1)).toBe('1 quantitativo')
  })

  it('mais de um fica no plural', () => {
    expect(formatQuantitativeCount(3)).toBe('3 quantitativos')
  })
})

describe('formatPartnerVoucherValue (área do parceiro)', () => {
  it('cortesia com valor 0 mostra "Cortesia"', () => {
    expect(formatPartnerVoucherValue({ valueCents: 0, quantitativeReference: true })).toBe(
      'Cortesia',
    )
  })

  it('valor 0 sem cortesia mostra R$ 0,00', () => {
    expect(formatPartnerVoucherValue({ valueCents: 0, quantitativeReference: false })).toMatch(
      /R\$\s0,00/,
    )
  })

  it('campo ausente é voucher comum, formatado em pt-BR a partir dos centavos', () => {
    expect(formatPartnerVoucherValue({ valueCents: 123456 })).toMatch(/R\$\s1\.234,56/)
  })
})

describe('isQuantitativeVoucher (nomes da API e do extrato)', () => {
  it('aceita os dois nomes e trata ausência como voucher comum', () => {
    expect(isQuantitativeVoucher({ quantitativeReference: true })).toBe(true)
    expect(isQuantitativeVoucher({ quantitativeReferenceSnapshot: true })).toBe(true)
    expect(isQuantitativeVoucher({})).toBe(false)
    expect(isQuantitativeVoucher(undefined)).toBe(false)
  })
})
