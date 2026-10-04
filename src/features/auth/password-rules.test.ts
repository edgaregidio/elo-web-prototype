import { describe, expect, it } from 'vitest'
import {
  PASSWORD_MESSAGES,
  PasswordAlreadyChangedError,
  SessionEndedError,
  classifyPasswordChangeError,
  passwordFieldError,
  validateNewPassword,
} from './password-rules'
import { ApiError } from '../../lib/api/api-error'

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

describe('passwordFieldError', () => {
  it('mapeia as recusas de campo comuns às duas trocas', () => {
    expect(
      passwordFieldError(
        new ApiError({ message: 'x', status: 400, responseBody: { message: 'too long' } }),
      ),
    ).toBe(PASSWORD_MESSAGES.rejected)
    expect(
      passwordFieldError(
        new ApiError({ message: 'x', status: 422, code: 'PASSWORD_CONFIRMATION_MISMATCH' }),
      ),
    ).toBe(PASSWORD_MESSAGES.mismatch)
    expect(
      passwordFieldError(new ApiError({ message: 'x', status: 422, code: 'PASSWORD_UNCHANGED' })),
    ).toBe(PASSWORD_MESSAGES.unchanged)
  })

  it('400/422 sem `code` só é recusa de campo com corpo de ValidationPipe (mensagem ou lista)', () => {
    expect(
      passwordFieldError(
        new ApiError({ message: 'x', status: 422, responseBody: { message: ['a', 'b'] } }),
      ),
    ).toBe(PASSWORD_MESSAGES.rejected)
    // Proxy, HTML, corpo vazio: não é sobre a senha.
    expect(passwordFieldError(new ApiError({ message: 'x', status: 400 }))).toBeNull()
    expect(
      passwordFieldError(
        new ApiError({ message: 'x', status: 400, responseBody: '<html>Bad Request</html>' }),
      ),
    ).toBeNull()
    expect(
      passwordFieldError(new ApiError({ message: 'x', status: 422, responseBody: {} })),
    ).toBeNull()
  })

  it('o resto não é recusa de campo', () => {
    expect(
      passwordFieldError(
        new ApiError({ message: 'x', status: 422, code: 'CURRENT_PASSWORD_INVALID' }),
      ),
    ).toBeNull()
    expect(passwordFieldError(new ApiError({ message: 'x', status: 401 }))).toBeNull()
    expect(passwordFieldError(new Error('x'))).toBeNull()
  })
})

describe('classifyPasswordChangeError', () => {
  const api = (status: number | undefined, code?: string, body?: unknown) =>
    new ApiError({ message: 'x', status, code, responseBody: body })

  it.each([
    [new PasswordAlreadyChangedError(), { kind: 'alreadyChanged' }],
    [api(422, 'PASSWORD_UNCHANGED'), { kind: 'field', message: PASSWORD_MESSAGES.unchanged }],
    [api(422, 'CURRENT_PASSWORD_INVALID'), { kind: 'currentInvalid' }],
    [api(401, 'TEMPORARY_PASSWORD_EXPIRED'), { kind: 'temporaryExpired' }],
    [api(401), { kind: 'sessionEnded' }],
    // 401 com `code` desconhecido é a sessão (ou o token restrito) que acabou.
    [api(401, 'ALGUM_CODIGO'), { kind: 'sessionEnded' }],
    [new SessionEndedError(), { kind: 'sessionEnded' }],
    [api(undefined), { kind: 'failed' }],
  ])('%s → %o', (error, expected) => {
    expect(classifyPasswordChangeError(error)).toEqual(expected)
  })
})
