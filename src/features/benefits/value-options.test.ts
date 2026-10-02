import { describe, expect, it } from 'vitest'
import {
  formatValueOptions,
  formatValueRange,
  isSingleValue,
  valueOptionsOf,
} from './value-options'

// `toLocaleString('pt-BR', { style: 'currency' })` separa "R$" do número com
// um espaço sem quebra (U+00A0); normaliza para o teste ler como o usuário.
const plain = (s: string) => s.replaceAll(String.fromCharCode(160), ' ')

describe('valueOptionsOf', () => {
  it('prefere a lista; cai para o tier deprecated; vazio sem nenhum', () => {
    expect(valueOptionsOf({ valueOptionsCents: [5000, 10000], valueTierCents: null })).toEqual([
      5000, 10000,
    ])
    expect(valueOptionsOf({ valueTierCents: 5000 })).toEqual([5000])
    expect(valueOptionsOf({ valueTierCents: null })).toEqual([])
    expect(valueOptionsOf({})).toEqual([])
  })
})

describe('formatValueOptions', () => {
  it('lista separada por ponto; vazia é travessão', () => {
    expect(plain(formatValueOptions([5000, 10000, 15000]))).toBe('R$ 50,00 · R$ 100,00 · R$ 150,00')
    expect(formatValueOptions([])).toBe('—')
  })
})

describe('formatValueRange', () => {
  it('faixa para vários, valor único para um', () => {
    expect(plain(formatValueRange([5000, 15000]))).toBe('R$ 50,00 a R$ 150,00')
    expect(plain(formatValueRange([5000]))).toBe('R$ 50,00')
  })
})

describe('isSingleValue', () => {
  it('só com exatamente um', () => {
    expect(isSingleValue([5000])).toBe(true)
    expect(isSingleValue([])).toBe(false)
    expect(isSingleValue([5000, 10000])).toBe(false)
  })
})
