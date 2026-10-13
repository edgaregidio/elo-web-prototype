import { describe, expect, it } from 'vitest'
import { EMAIL_INVALID_MESSAGE, EMAIL_REQUIRED_MESSAGE, emailFieldError } from './email-field-rule'

describe('emailFieldError — o campo "E-mail" do login e do esqueci (PP-250)', () => {
  it('vazio ou só espaços pede o e-mail', () => {
    expect(emailFieldError('')).toBe(EMAIL_REQUIRED_MESSAGE)
    expect(emailFieldError('   ')).toBe(EMAIL_REQUIRED_MESSAGE)
  })
  it('um login antigo (não é e-mail) é recusado', () => {
    expect(emailFieldError('maria.silva')).toBe(EMAIL_INVALID_MESSAGE)
  })
  it('e-mail legado que a migration gravou (TLD curto, com dígito, ponto no fim) passa: o formato é da API', () => {
    expect(emailFieldError('ana@gav.c')).toBeNull()
    expect(emailFieldError('joao@empresa.1a')).toBeNull()
    expect(emailFieldError('ana@gav.com.')).toBeNull()
  })
  it('e-mail válido, mesmo com espaços nas pontas e maiúsculas, passa', () => {
    expect(emailFieldError('  Maria@GAV.com.br ')).toBeNull()
  })
})
