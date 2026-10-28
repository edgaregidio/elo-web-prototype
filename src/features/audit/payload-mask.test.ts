import { describe, expect, it } from 'vitest'
import { maskPayload } from './payload-mask'

describe('maskPayload', () => {
  it('mascara e-mail, telefone e documento pelo nome da chave', () => {
    const masked = maskPayload({
      recipientEmail: 'maria@exemplo.test',
      phone: '+5562999990000',
      documento: '11122233344',
      cpf: '11122233344',
      cnpj: '11222333000144',
    })
    expect(masked.recipientEmail).toMatch(/^ma\*+$/)
    expect(masked.phone).toMatch(/^\+5\*+$/)
    expect(masked.documento).toMatch(/^11\*+$/)
    expect(masked.cpf).toMatch(/^11\*+$/)
    expect(masked.cnpj).toMatch(/^11\*+$/)
  })

  it('review: a chave em inglês `document` e valores numéricos também são mascarados', () => {
    const masked = maskPayload({ document: '11122233344', documentNumber: '99', cpf: 11122233344 })
    expect(masked.document).toMatch(/^11\*+$/)
    expect(masked.documentNumber).toBe('**')
    expect(masked.cpf).toMatch(/^11\*+$/)
  })

  it('review: valores em lista sob chave sensível também são mascarados', () => {
    const masked = maskPayload({
      emails: ['joao@x.com'],
      phones: [{ number: '+5562999990000' }],
    }) as { emails: string[]; phones: { number: string }[] }
    expect(masked.emails[0]).toMatch(/^jo\*+$/)
    expect(masked.phones[0].number).toMatch(/^\+5\*+$/)
  })

  it('não toca chaves não sensíveis', () => {
    const masked = maskPayload({ reason: 'ADMIN_RESET', expiresAt: '2026-10-01' })
    expect(masked).toEqual({ reason: 'ADMIN_RESET', expiresAt: '2026-10-01' })
  })

  it('percorre objetos e arrays aninhados', () => {
    const masked = maskPayload({
      details: { nested: { email: 'ana@exemplo.test' } },
      list: [{ telefone: '62999990000' }],
    })
    expect((masked.details as { nested: { email: string } }).nested.email).not.toContain(
      'ana@exemplo.test',
    )
    expect((masked.list as { telefone: string }[])[0].telefone).not.toContain('62999990000')
  })

  it('valor curto (≤2 chars) não revela nada', () => {
    const masked = maskPayload({ cpf: 'ab' })
    expect(masked.cpf).toBe('**')
  })

  it('valor não-string sob chave sensível não é mascarado (nada a mascarar)', () => {
    const masked = maskPayload({ email: null })
    expect(masked.email).toBeNull()
  })
})
