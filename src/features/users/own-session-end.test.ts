import { describe, expect, it } from 'vitest'
import { ownPatchSessionEnd } from './own-session-end'

describe('ownPatchSessionEnd — o PATCH da própria conta encerra a sessão? (PP-203)', () => {
  it.each([
    [{ active: false }, 'deactivated'],
    [{ active: false, establishmentId: 'est-1' }, 'deactivated'],
    [{ establishmentId: 'est-1' }, 'access_changed'],
    // `null` é mover para a GAV central: também é movimento.
    [{ establishmentId: null }, 'access_changed'],
    [{ pagana: false }, 'access_changed'],
  ] as const)('%j → %s', (changes, reason) => {
    expect(ownPatchSessionEnd(changes)).toBe(reason)
  })

  it.each([
    [{ name: 'Novo' }],
    [{ email: 'novo@gav.com.br' }],
    // O papel não leva as permissões (vêm dos grants): a API não sobe a versão.
    [{ roleId: 'role-x' }],
    // Conceder `pagana` não revoga.
    [{ pagana: true }],
    [{ active: true }],
  ])('%j → a sessão segue', (changes) => {
    expect(ownPatchSessionEnd(changes)).toBeNull()
  })
})
