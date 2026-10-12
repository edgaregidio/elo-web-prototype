import { describe, expect, it } from 'vitest'
import { attachmentAvailability } from './statement-mappers'

describe('attachmentAvailability (PP-62)', () => {
  it('lê o status quando a API o manda', () => {
    expect(attachmentAvailability({ key: 'k', status: 'UNAVAILABLE' })).toBe('UNAVAILABLE')
    expect(attachmentAvailability({ key: 'k', status: 'ABSENT', present: false })).toBe('ABSENT')
  })

  it('numa API anterior à release, cai no present antigo', () => {
    expect(attachmentAvailability({ key: 'k', present: true })).toBe('PRESENT')
    expect(attachmentAvailability({ key: 'k', present: false })).toBe('ABSENT')
  })
})
