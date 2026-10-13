import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api/api-error'
import { API_CODE_MESSAGES } from '../../lib/errors/sharedMessages'
import {
  caseOnlyEmailNotice,
  emailFieldErrorOf,
  emailFilledNotice,
  pendingEmailNotice,
} from './user-errors'

const apiError = (status: number, code?: string) =>
  new ApiError({ op: 'user.update', status, code, userMessage: 'x', technicalMessage: 'x' })

describe('emailFieldErrorOf (PP-250)', () => {
  it('EMAIL_TAKEN e LOGIN_EMAIL_MISMATCH são do campo, com o texto do catálogo', () => {
    expect(emailFieldErrorOf(apiError(409, 'EMAIL_TAKEN'))).toBe(API_CODE_MESSAGES.EMAIL_TAKEN)
    expect(emailFieldErrorOf(apiError(400, 'LOGIN_EMAIL_MISMATCH'))).toBe(
      API_CODE_MESSAGES.LOGIN_EMAIL_MISMATCH,
    )
  })
  it('EMAIL_CHANGE_UNAVAILABLE não é do campo (nenhum endereço resolve)', () => {
    expect(emailFieldErrorOf(apiError(409, 'EMAIL_CHANGE_UNAVAILABLE'))).toBeNull()
  })
  it('sem código, ou fora de ApiError: nada', () => {
    expect(emailFieldErrorOf(apiError(409))).toBeNull()
    expect(emailFieldErrorOf(new Error('x'))).toBeNull()
  })
})

describe('pendingEmailNotice (PP-250)', () => {
  it('com troca pendente: para onde o link foi e que o atual segue valendo', () => {
    expect(pendingEmailNotice({ pendingEmail: 'novo@gav.com.br' }, ' Novo@GAV.com.br ')).toEqual({
      title: 'Confirmação de e-mail enviada',
      description:
        'Enviamos um link para novo@gav.com.br. O e-mail atual continua valendo para entrar até o novo ser confirmado.',
    })
  })
  it('sem troca pendente (ou API anterior): nada', () => {
    expect(pendingEmailNotice({ pendingEmail: null }, 'novo@gav.com.br')).toBeNull()
    expect(pendingEmailNotice({}, 'novo@gav.com.br')).toBeNull()
    expect(pendingEmailNotice(undefined, 'novo@gav.com.br')).toBeNull()
  })
  it('e-mail não enviado neste PATCH: nada, mesmo com troca pendente', () => {
    expect(pendingEmailNotice({ pendingEmail: 'novo@gav.com.br' }, undefined)).toBeNull()
  })
  it('a pendência é OUTRA (mudança só de caixa com troca já pendente): nenhum link saiu agora', () => {
    expect(pendingEmailNotice({ pendingEmail: 'novo@gav.com.br' }, 'Ana@gav.com.br')).toBeNull()
  })
})

describe('emailFilledNotice (PP-419)', () => {
  it('conta sem e-mail que recebeu o enviado: cadastrado, sem afirmar o envio do link', () => {
    expect(emailFilledNotice({ email: 'novo@gav.com.br' }, ' Novo@gav.com.br ', '')).toEqual({
      title: 'E-mail cadastrado',
      description:
        'novo@gav.com.br já é o e-mail de entrada. Se a validação de e-mail estiver ativa, enviamos um link para validá-lo.',
    })
    expect(emailFilledNotice({ email: 'novo@gav.com.br' }, 'novo@gav.com.br', null)).not.toBeNull()
  })
  it('conta com e-mail (mudança só de caixa), resposta com outro e-mail ou nada enviado: nada', () => {
    expect(
      emailFilledNotice({ email: 'ANA@gav.com.br' }, 'ANA@gav.com.br', 'ana@gav.com.br'),
    ).toBeNull()
    expect(emailFilledNotice({ email: null }, 'novo@gav.com.br', '')).toBeNull()
    expect(emailFilledNotice({ email: 'novo@gav.com.br' }, undefined, '')).toBeNull()
  })
})

describe('caseOnlyEmailNotice (PP-250)', () => {
  const unverified = { email: 'ana@gav.com.br', emailVerified: false, pendingEmail: null }
  const written = { email: 'Ana@gav.com.br', pendingEmail: null, active: true }

  it('ativa, não validada, sem troca pendente: link novo para a grafia nova', () => {
    expect(caseOnlyEmailNotice(written, 'Ana@gav.com.br', unverified)).toEqual({
      title: 'Link de validação enviado',
      description:
        'Enviamos um link de validação para Ana@gav.com.br; o link anterior deixou de valer.',
    })
  })
  it('inativa (depois do PATCH): o link sai na reativação', () => {
    expect(
      caseOnlyEmailNotice({ ...written, active: false }, 'Ana@gav.com.br', unverified),
    ).toEqual({
      title: 'E-mail atualizado',
      description: 'O link de validação será enviado quando a conta for reativada.',
    })
  })
  it('validada, validação desconhecida ou com troca pendente: nada', () => {
    expect(
      caseOnlyEmailNotice(written, 'Ana@gav.com.br', { ...unverified, emailVerified: true }),
    ).toBeNull()
    expect(caseOnlyEmailNotice(written, 'Ana@gav.com.br', { email: 'ana@gav.com.br' })).toBeNull()
    expect(
      caseOnlyEmailNotice(written, 'Ana@gav.com.br', {
        ...unverified,
        pendingEmail: 'x@gav.com.br',
      }),
    ).toBeNull()
  })
  it('não é mudança só de caixa (mesma grafia, outro endereço, nada enviado, sem e-mail antes): nada', () => {
    expect(caseOnlyEmailNotice(written, ' ana@gav.com.br ', unverified)).toBeNull()
    expect(caseOnlyEmailNotice(written, 'outro@gav.com.br', unverified)).toBeNull()
    expect(caseOnlyEmailNotice(written, undefined, unverified)).toBeNull()
    expect(
      caseOnlyEmailNotice(written, 'Ana@gav.com.br', { ...unverified, email: null }),
    ).toBeNull()
  })
})
