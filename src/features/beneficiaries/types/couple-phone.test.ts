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

  it('documenta o limite conhecido: estrangeiro cru de 10/11 dígitos passa como brasileiro', () => {
    // "12025550123" é um número dos EUA com o "1" do país colado, sem "+".
    // Sem o "+", o único sinal que a função tem é o TAMANHO (12/13 dígitos
    // indicariam DDI embutido) -- com 11 dígitos, "12" é lido como DDD (é um
    // DDD real, São José dos Campos), e o resto como assinante. Não dá pra
    // rejeitar isso sem uma tabela de DDD que nem o backend tem (ele aplica
    // a MESMA regex e tem o MESMO ponto cego) -- ver o comentário na
    // heurística em couple-phone.ts. Isso é aceito, não é bug: este teste
    // existe para que a próxima pessoa NÃO tente "consertar" com uma tabela
    // que deixaria a web mais estrita que a API que ela fala com.
    expect(normalizeCouplePhoneToE164('12025550123')).toBe('+5512025550123')
  })
})
