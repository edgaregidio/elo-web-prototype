import { describe, expect, it } from 'vitest'
import { PASSWORD_MESSAGES, validateNewPassword } from './password-rules'

describe('validateNewPassword', () => {
  const base = {
    newPassword: 'nova-senha-1',
    confirmPassword: 'nova-senha-1',
    isSameAsCurrent: (password: string) => password === 'senha-atual',
  }

  it('aceita uma senha válida', () => {
    expect(validateNewPassword(base)).toBeNull()
  })

  it('exige no mínimo 8 caracteres', () => {
    expect(validateNewPassword({ ...base, newPassword: 'abc', confirmPassword: 'abc' })).toBe(
      PASSWORD_MESSAGES.tooShort,
    )
  })

  it('exige confirmação igual', () => {
    expect(validateNewPassword({ ...base, confirmPassword: 'outra-senha' })).toBe(
      PASSWORD_MESSAGES.mismatch,
    )
  })

  it('exige senha diferente da atual', () => {
    expect(
      validateNewPassword({ ...base, newPassword: 'senha-atual', confirmPassword: 'senha-atual' }),
    ).toBe(PASSWORD_MESSAGES.unchanged)
  })

  it('a regra "diferente da atual" é do predicado de quem chama', () => {
    const isSameAsCurrent = (password: string) => password === 'nova-senha-1'
    expect(validateNewPassword({ ...base, isSameAsCurrent })).toBe(PASSWORD_MESSAGES.unchanged)
    expect(validateNewPassword({ ...base, isSameAsCurrent: () => false })).toBeNull()
  })

  it('tamanho e confirmação são conferidos antes da senha atual', () => {
    const isSameAsCurrent = () => true
    expect(
      validateNewPassword({ newPassword: 'abc', confirmPassword: 'abc', isSameAsCurrent }),
    ).toBe(PASSWORD_MESSAGES.tooShort)
    expect(validateNewPassword({ ...base, confirmPassword: 'outra-senha', isSameAsCurrent })).toBe(
      PASSWORD_MESSAGES.mismatch,
    )
  })

  it('os textos são os da spec', () => {
    expect(PASSWORD_MESSAGES).toMatchObject({
      tooShort: 'A senha precisa ter pelo menos 8 caracteres.',
      mismatch: 'As senhas não conferem.',
      unchanged: 'A nova senha precisa ser diferente da atual.',
      currentInvalid: 'Senha atual incorreta.',
      restrictedExpired: 'Sua sessão para trocar a senha expirou. Entre novamente.',
      temporaryExpired: 'Sua senha temporária expirou. Peça uma nova ao administrador.',
      sessionExpired: 'Sua sessão expirou. Entre novamente.',
    })
  })
})
