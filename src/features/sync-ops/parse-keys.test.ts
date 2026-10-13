import { describe, expect, it } from 'vitest'
import { parseReplayKeys } from './parse-keys'

describe('parseReplayKeys', () => {
  it('separa por espaço, vírgula, ponto-e-vírgula e quebra de linha', () => {
    expect(parseReplayKeys('10, 20;30\n40\t50  60\r\n70', 500)).toEqual({
      valid: ['10', '20', '30', '40', '50', '60', '70'],
      invalid: [],
      duplicates: 0,
      overLimit: 0,
    })
  })

  it('descarta vazios', () => {
    expect(parseReplayKeys(' , ;\n\n ', 500)).toEqual({
      valid: [],
      invalid: [],
      duplicates: 0,
      overLimit: 0,
    })
  })

  it('deduplica preservando a ordem e conta as repetidas', () => {
    expect(parseReplayKeys('10, 20\n20 10 30 20', 500)).toEqual({
      valid: ['10', '20', '30'],
      invalid: [],
      duplicates: 3,
      overLimit: 0,
    })
  })

  it('classifica como inválido o que não é id do TSE, sem repetir', () => {
    expect(parseReplayKeys('10, 20\n20 abc 0 01 1.5 -3 abc', 500)).toEqual({
      valid: ['10', '20'],
      invalid: ['abc', '0', '01', '1.5', '-3'],
      duplicates: 2,
      overLimit: 0,
    })
  })

  it('aceita até 18 dígitos e recusa 19 (CPF colado, duas colunas juntas)', () => {
    expect(parseReplayKeys('123456789012345678 1234567890123456789', 500)).toEqual({
      valid: ['123456789012345678'],
      invalid: ['1234567890123456789'],
      duplicates: 0,
      overLimit: 0,
    })
  })

  it('conta o excesso sobre o limite sem cortar a lista', () => {
    const text = Array.from({ length: 7 }, (_, i) => String(i + 1)).join(' ')
    const parsed = parseReplayKeys(text, 5)
    expect(parsed.valid).toHaveLength(7)
    expect(parsed.overLimit).toBe(2)
  })
})
