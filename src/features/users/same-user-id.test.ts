import { describe, expect, it } from 'vitest'
import { sameUserId } from './same-user-id'

describe('sameUserId', () => {
  it('ignora a caixa, como o `sameId` da API', () => {
    expect(sameUserId('ABC-1', 'abc-1')).toBe(true)
  })
  it.each([
    ['abc-1', 'abc-2'],
    [undefined, 'abc-1'],
    ['abc-1', null],
    ['', ''],
  ])('%s × %s → false', (a, b) => {
    expect(sameUserId(a, b)).toBe(false)
  })
})
