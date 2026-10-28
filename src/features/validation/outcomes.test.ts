import { describe, expect, it } from 'vitest'
import { OUTCOME_COPY, resolveOutcomeCopy } from './outcomes'
import type { ValidationOutcome } from './types/validation.types'

describe('resolveOutcomeCopy', () => {
  it.each(Object.keys(OUTCOME_COPY) as ValidationOutcome[])('%s tem título e subtítulo', (outcome) => {
    const c = resolveOutcomeCopy({ outcome })
    expect(c.title).toBeTruthy()
    expect(c.subtitle).toBeTruthy()
  })

  it.each([
    ['SIGNATURE_INVALID', 'Este QR não foi emitido pela plataforma'],
    ['UNKNOWN_KID', 'Este QR não foi emitido pela plataforma'],
    ['MALFORMED', 'Este QR não foi emitido pela plataforma'],
    ['NOT_FOUND', 'Não encontramos esse código'],
  ])('rejection_reason %s muda o subtítulo', (reason, text) => {
    const c = resolveOutcomeCopy({ outcome: 'UNKNOWN_CODE', rejection_reason: reason })
    expect(c.subtitle).toBe(text)
    expect(c.title).toBe('Código inválido')
  })

  it('razão ausente, desconhecida ou herdada cai no texto do outcome', () => {
    const base = OUTCOME_COPY.UNKNOWN_CODE
    expect(resolveOutcomeCopy({ outcome: 'UNKNOWN_CODE' })).toEqual(base)
    expect(resolveOutcomeCopy({ outcome: 'UNKNOWN_CODE', rejection_reason: 'NOVA_RAZAO' })).toEqual(base)
    expect(resolveOutcomeCopy({ outcome: 'UNKNOWN_CODE', rejection_reason: 'toString' })).toEqual(base)
    expect(resolveOutcomeCopy({ outcome: 'BLOCKED', rejection_reason: 'TERMINAL_STATE' })).toEqual(OUTCOME_COPY.BLOCKED)
  })

  it('BLOCKED + CANCELLED vira "Voucher cancelado"; outros status não', () => {
    expect(resolveOutcomeCopy({ outcome: 'BLOCKED', voucherStatus: 'CANCELLED' }).title).toBe('Voucher cancelado')
    expect(resolveOutcomeCopy({ outcome: 'BLOCKED', voucherStatus: 'BLOCKED' }).title).toBe('Voucher bloqueado')
    expect(resolveOutcomeCopy({ outcome: 'EXPIRED', voucherStatus: 'CANCELLED' }).title).toBe('Brinde expirado')
  })

  it('outcome desconhecido não quebra', () => {
    expect(resolveOutcomeCopy({ outcome: 'X' as ValidationOutcome }).title).toBe('Código inválido')
  })

  it('consulta: SUCCESS vira "Disponível para entrega"; recusas não mudam', () => {
    expect(resolveOutcomeCopy({ outcome: 'SUCCESS', lookup: true }).title).toBe('Disponível para entrega')
    expect(resolveOutcomeCopy({ outcome: 'SUCCESS' }).title).toBe('Brinde validado!')
    expect(resolveOutcomeCopy({ outcome: 'EXPIRED', lookup: true })).toEqual(OUTCOME_COPY.EXPIRED)
  })
})
