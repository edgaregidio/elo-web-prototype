import { describe, expect, it } from 'vitest'
import { isValidEmail, sameEmail } from './email'

describe('isValidEmail', () => {
  it.each(['ana@gav.com.br', 'ana@gav.xn--p1ai', 'ana@gav.co1', 'a.b+c@sub.example.io'])(
    'aceita %j',
    (email) => expect(isValidEmail(email)).toBe(true),
  )
  it.each([
    '',
    'ana',
    'maria.silva',
    'ana@gav',
    'ana@gav.c',
    'ana@gav.123',
    'a b@gav.com',
    '@gav.com',
  ])('recusa %j', (email) => expect(isValidEmail(email)).toBe(false))
})

describe('sameEmail — como a API compara a credencial (PP-250)', () => {
  it('ignora as pontas e a caixa', () => {
    expect(sameEmail(' EU@gav.com.br ', 'eu@gav.com.br')).toBe(true)
  })
  it('endereços diferentes não casam', () => {
    expect(sameEmail('eu@gav.com.br', 'outra@gav.com.br')).toBe(false)
  })
  it('vazio ou ausente nunca casa', () => {
    expect(sameEmail('', '')).toBe(false)
    expect(sameEmail('  ', '  ')).toBe(false)
    expect(sameEmail(undefined, null)).toBe(false)
    expect(sameEmail('eu@gav.com.br', null)).toBe(false)
  })
})
