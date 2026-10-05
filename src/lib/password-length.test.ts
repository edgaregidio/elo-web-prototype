import { describe, expect, it } from 'vitest'
import { passwordLength } from './password-length'

// Os mesmos números do `isLength` do validator.js 13.15 (backend).
describe('passwordLength', () => {
  it.each([
    ['abc', 3],
    ['😀😀', 2],
    ['\u2764\uFE0F\u2764\uFE0F', 2],
    ['😀\uFE0F', 1],
    ['\uFE0F', 1],
    ['\uFE0Fabc', 4],
    ['a\uFE0F\uFE0F', 2],
    ['a\uFE0E', 1],
  ])('%j → %i', (password, expected) => {
    expect(passwordLength(password)).toBe(expected)
  })
})
