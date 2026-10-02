import { describe, expect, it } from 'vitest'
import { parseBrlToCents } from './parse-value-input'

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
})
