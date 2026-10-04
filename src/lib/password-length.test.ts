import { describe, expect, it } from 'vitest'
import { passwordLength } from './password-length'

// Os mesmos números do `isLength` do validator.js 13.15 (backend).
describe('passwordLength', () => {
  it.each([
    ['abc', 3],
    ['😀😀', 2],
    ['❤️❤️', 2],
    ['😀️', 1],
    ['️', 1],
    ['️abc', 4],
    ['a️️', 2],
    ['a︎', 1],
  ])('%j → %i', (password, expected) => {
    expect(passwordLength(password)).toBe(expected)
  })
})
