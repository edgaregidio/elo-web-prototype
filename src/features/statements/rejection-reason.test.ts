import { describe, expect, it } from 'vitest'
import {
  STATEMENT_REJECTION_REASON_MAX_LENGTH,
  isRejectionReasonSendable,
  normalizeRejectionReason,
} from './rejection-reason'

const MAX = STATEMENT_REJECTION_REASON_MAX_LENGTH

describe('normalizeRejectionReason', () => {
  it('apara só as pontas, como o servidor antes de gravar', () => {
    expect(normalizeRejectionReason('  NF ilegível\n')).toBe('NF ilegível')
    expect(normalizeRejectionReason('a  b')).toBe('a  b')
  })
})

describe('isRejectionReasonSendable (PP-471)', () => {
  it('vazio ou só espaços não é enviável', () => {
    expect(isRejectionReasonSendable('')).toBe(false)
    expect(isRejectionReasonSendable(' \n\t ')).toBe(false)
  })

  it('aceita até o limite e recusa um caractere acima', () => {
    expect(isRejectionReasonSendable('a'.repeat(MAX))).toBe(true)
    expect(isRejectionReasonSendable('a'.repeat(MAX + 1))).toBe(false)
  })

  it('o limite vale para o texto aparado: espaços nas pontas não contam', () => {
    expect(isRejectionReasonSendable(`  ${'a'.repeat(MAX)}  `)).toBe(true)
    expect(isRejectionReasonSendable(`  ${'a'.repeat(MAX + 1)}  `)).toBe(false)
  })
})
