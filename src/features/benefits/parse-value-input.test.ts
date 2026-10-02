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
})
