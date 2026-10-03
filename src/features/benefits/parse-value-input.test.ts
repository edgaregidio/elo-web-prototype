import { describe, expect, it } from 'vitest'
import { MAX_VALUE_CENTS, exceedsMaxValue, parseBrlToCents } from './parse-value-input'

describe('parseBrlToCents', () => {
  it('vírgula e ponto decimais, inteiro, espaços', () => {
    expect(parseBrlToCents('50,00')).toBe(5000)
    expect(parseBrlToCents('50.5')).toBe(5050)
    expect(parseBrlToCents(' 50 ')).toBe(5000)
  })
  it('zero, negativo e lixo → null', () => {
    expect(parseBrlToCents('0')).toBeNull()
    expect(parseBrlToCents('-5')).toBeNull()
    expect(parseBrlToCents('abc')).toBeNull()
    expect(parseBrlToCents('')).toBeNull()
  })

  it('milhar com ponto e decimal com vírgula', () => {
    expect(parseBrlToCents('1.000,00')).toBe(100000)
    expect(parseBrlToCents('1.000')).toBe(100000)
    expect(parseBrlToCents('1.234,56')).toBe(123456)
    expect(parseBrlToCents('0,5')).toBe(50)
    expect(parseBrlToCents('1.500')).toBe(150000)
    expect(parseBrlToCents('1.5')).toBe(150)
    expect(parseBrlToCents('1,5')).toBe(150)
  })

  it('formatos ambíguos ou inválidos → null', () => {
    expect(parseBrlToCents('1,500.50')).toBeNull()
    expect(parseBrlToCents('1e3')).toBeNull()
    expect(parseBrlToCents('50abc')).toBeNull()
    expect(parseBrlToCents('0,004')).toBeNull()
    expect(parseBrlToCents('0,00')).toBeNull()
    expect(parseBrlToCents('12.34.56')).toBeNull()
    expect(parseBrlToCents('-5')).toBeNull()
  })

  it('zero à esquerda no milhar → null; centavos pequenos seguem valendo', () => {
    for (const t of ['0.050', '0.001', '000.000,01', '01.500']) {
      expect(parseBrlToCents(t)).toBeNull()
    }
    expect(parseBrlToCents('0.05')).toBe(5)
    expect(parseBrlToCents('0,05')).toBe(5)
    expect(parseBrlToCents('1.500')).toBe(150000)
    expect(parseBrlToCents('10.000,50')).toBe(1000050)
  })

  it('teto do int do Postgres', () => {
    expect(MAX_VALUE_CENTS).toBe(2_147_483_647)
    expect(parseBrlToCents('21.474.836,47')).toBe(2_147_483_647)
    expect(parseBrlToCents('21.474.836,48')).toBeNull()
    expect(parseBrlToCents('100.000.000,00')).toBeNull()
    expect(exceedsMaxValue('21.474.836,48')).toBe(true)
    expect(exceedsMaxValue('100.000.000,00')).toBe(true)
    expect(exceedsMaxValue('21.474.836,47')).toBe(false)
    expect(exceedsMaxValue('abc')).toBe(false)
  })

  it('bem formado, mas além do inteiro seguro do JS: "muito alto", não "inválido"', () => {
    for (const text of ['99999999999999999', '999.999.999.999.999.999,99', '99999999999999999,5']) {
      expect(parseBrlToCents(text)).toBeNull()
      expect(exceedsMaxValue(text)).toBe(true)
    }
    expect(exceedsMaxValue('1e30')).toBe(false)
    expect(exceedsMaxValue('0')).toBe(false)
  })
})
