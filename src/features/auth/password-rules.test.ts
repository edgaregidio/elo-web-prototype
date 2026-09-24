import { describe, expect, it } from 'vitest'
import { PASSWORD_MESSAGES, validateNewPassword } from './password-rules'

describe('validateNewPassword', () => {
  const base = { currentPassword: 'senha-atual', newPassword: 'nova-senha-1', confirmPassword: 'nova-senha-1' }

  it('aceita uma senha válida', () => {
    expect(validateNewPassword(base)).toBeNull()
  })

  it('exige no mínimo 8 caracteres', () => {
    expect(validateNewPassword({ ...base, newPassword: 'abc', confirmPassword: 'abc' })).toBe(PASSWORD_MESSAGES.tooShort)
  })

  it('exige confirmação igual', () => {
    expect(validateNewPassword({ ...base, confirmPassword: 'outra-senha' })).toBe(PASSWORD_MESSAGES.mismatch)
  })

  it('exige senha diferente da atual', () => {
    expect(
      validateNewPassword({ ...base, newPassword: 'senha-atual', confirmPassword: 'senha-atual' }),
    ).toBe(PASSWORD_MESSAGES.unchanged)
  })

  it('os textos são os da spec', () => {
    expect(PASSWORD_MESSAGES).toMatchObject({
      tooShort: 'A senha precisa ter pelo menos 8 caracteres.',
      mismatch: 'As senhas não conferem.',
      unchanged: 'A nova senha precisa ser diferente da atual.',
      currentInvalid: 'Senha atual incorreta.',
      restrictedExpired: 'Sua sessão para trocar a senha expirou. Entre novamente.',
      temporaryExpired: 'Sua senha temporária expirou. Peça uma nova ao administrador.',
      adminRequired: 'Seu administrador pediu uma nova senha. Entre novamente.',
      sessionExpired: 'Sua sessão expirou. Entre novamente.',
    })
  })
})
