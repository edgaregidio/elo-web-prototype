import { describe, expect, it } from 'vitest'
import { normalizeCouplePhoneToE164 } from './couple-phone'

describe('normalizeCouplePhoneToE164', () => {
  it('normaliza o formato mais comum de digitação (parênteses + hífen)', () => {
    expect(normalizeCouplePhoneToE164('(62) 99999-0000')).toBe('+5562999990000')
  })

  it('normaliza só dígitos, sem DDI', () => {
    expect(normalizeCouplePhoneToE164('62999990000')).toBe('+5562999990000')
  })

  it('normaliza com "+55" e espaços', () => {
    expect(normalizeCouplePhoneToE164('+55 62 99999-0000')).toBe('+5562999990000')
  })

  it('aceita fixo (8 dígitos de assinante), que a mesma regex do backend permite', () => {
    expect(normalizeCouplePhoneToE164('(62) 3333-0000')).toBe('+556233330000')
  })

  it('rejeita DDI não-brasileiro', () => {
    expect(normalizeCouplePhoneToE164('+1 202 555 0173')).toBeNull()
  })

  it('rejeita número sem DDD (curto demais)', () => {
    expect(normalizeCouplePhoneToE164('999990000')).toBeNull()
  })

  it('rejeita lixo não numérico', () => {
    expect(normalizeCouplePhoneToE164('não tenho celular')).toBeNull()
  })

  it('retorna null para string vazia (representa "sem telefone")', () => {
    expect(normalizeCouplePhoneToE164('')).toBeNull()
    expect(normalizeCouplePhoneToE164('   ')).toBeNull()
  })
})
