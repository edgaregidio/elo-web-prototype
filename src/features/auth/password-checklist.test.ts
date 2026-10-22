import { describe, expect, it } from 'vitest'
import { evaluatePasswordRules } from './password-checklist'

const metOf = (newPassword: string, confirmPassword: string, currentPassword: string) => {
  const rules = evaluatePasswordRules({ newPassword, confirmPassword, currentPassword })
  return Object.fromEntries(rules.map((r) => [r.id, r.met]))
}

describe('evaluatePasswordRules', () => {
  it('todas falsas pra campos vazios (visíveis desde o início, não marcadas)', () => {
    expect(metOf('', '', '')).toEqual({
      minLength: false,
      matchesConfirmation: false,
      differsFromCurrent: false,
    })
  })

  it('minLength marca com 8+ caracteres, não com 7', () => {
    expect(metOf('1234567', '', '')).toMatchObject({ minLength: false })
    expect(metOf('12345678', '', '')).toMatchObject({ minLength: true })
  })

  it('matchesConfirmation só marca quando as duas são iguais e a confirmação não é vazia', () => {
    expect(metOf('abcdefgh', '', '')).toMatchObject({ matchesConfirmation: false })
    expect(metOf('abcdefgh', 'abcdefgx', '')).toMatchObject({ matchesConfirmation: false })
    expect(metOf('abcdefgh', 'abcdefgh', '')).toMatchObject({ matchesConfirmation: true })
  })

  it('differsFromCurrent não marca sem a senha atual preenchida, mesmo sendo diferente', () => {
    expect(metOf('nova-senha', '', '')).toMatchObject({ differsFromCurrent: false })
  })

  it('differsFromCurrent marca quando a atual está preenchida e é diferente da nova', () => {
    expect(metOf('nova-senha', '', 'senha-atual')).toMatchObject({ differsFromCurrent: true })
  })

  it('differsFromCurrent não marca quando a nova é igual à atual', () => {
    expect(metOf('mesma-senha', '', 'mesma-senha')).toMatchObject({ differsFromCurrent: false })
  })

  it('as três marcam juntas num caso válido completo', () => {
    expect(metOf('nova-senha-123', 'nova-senha-123', 'senha-atual-456')).toEqual({
      minLength: true,
      matchesConfirmation: true,
      differsFromCurrent: true,
    })
  })
})
