import { describe, expect, it } from 'vitest'
import { readResetToken } from './password-reset'

describe('readResetToken — o token do link, para a rota e a página', () => {
  it.each([
    ['#tok-A', 'tok-A'],
    ['#a%2Fb', 'a%2Fb'],
    ['#', ''],
    ['', ''],
  ])('fragmento %j → %j (sem decodificar)', (hash, token) => {
    expect(readResetToken({ hash })).toBe(token)
  })
})
