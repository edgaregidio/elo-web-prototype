import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api/api-error'
import { API_CODE_MESSAGES } from '../../lib/errors/sharedMessages'
import {
  caseOnlyEmailNotice,
  EMAIL_FILL_HELP,
  emailFieldErrorOf,
  emailFilledNotice,
  emailHelpText,
  emailSaveNotice,
  pendingEmailNotice,
  PROFILE_ASSIGNMENT_CODE_MESSAGES,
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

describe('pendingEmailNotice — conta inativa (PP-250)', () => {
  it('não afirma o envio: o link sai na reativação', () => {
    expect(
      pendingEmailNotice({ pendingEmail: 'nova@gav.com.br', active: false }, 'nova@gav.com.br'),
    ).toEqual({
      title: 'Troca de e-mail pendente',
      description:
        'A troca para nova@gav.com.br fica pendente. Se a validação de e-mail estiver ativa, o link de confirmação será enviado quando a conta for reativada.',
    })
  })
  it('ativa (ou sem o campo): o aviso de envio', () => {
    expect(
      pendingEmailNotice({ pendingEmail: 'nova@gav.com.br', active: true }, 'nova@gav.com.br')
        ?.title,
    ).toBe('Confirmação de e-mail enviada')
    expect(pendingEmailNotice({ pendingEmail: 'nova@gav.com.br' }, 'nova@gav.com.br')?.title).toBe(
      'Confirmação de e-mail enviada',
    )
  })
})

describe('caseOnlyEmailNotice (PP-250)', () => {
  const unverified = { email: 'ana@gav.com.br', emailVerified: false, pendingEmail: null }
  const written = { email: 'Ana@gav.com.br', pendingEmail: null, active: true }

  it('ativa, não validada, sem troca pendente: link novo para a grafia nova', () => {
    expect(caseOnlyEmailNotice(written, 'Ana@gav.com.br', unverified)).toEqual({
      title: 'E-mail atualizado',
      description:
        'Se a validação de e-mail estiver ativa, enviamos um link de validação para Ana@gav.com.br; o link anterior deixou de valer.',
    })
  })
  it('inativa (depois do PATCH): o link sai na reativação', () => {
    expect(
      caseOnlyEmailNotice({ ...written, active: false }, 'Ana@gav.com.br', unverified),
    ).toEqual({
      title: 'E-mail atualizado',
      description:
        'Se a validação de e-mail estiver ativa, o link de validação será enviado quando a conta for reativada.',
    })
  })
  it('validada depois de a tela carregar: a resposta do PATCH manda, nada de link', () => {
    expect(
      caseOnlyEmailNotice({ ...written, emailVerified: true }, 'Ana@gav.com.br', unverified),
    ).toBeNull()
    expect(
      caseOnlyEmailNotice({ ...written, emailVerified: false }, 'Ana@gav.com.br', {
        ...unverified,
        emailVerified: true,
      }),
    ).not.toBeNull()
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

describe('emailFilledNotice — conta inativa (PP-419)', () => {
  it('a resposta diz inativa: não promete link, ele sai na reativação', () => {
    expect(
      emailFilledNotice({ email: 'novo@gav.com.br', active: false }, 'novo@gav.com.br', null),
    ).toEqual({
      title: 'E-mail cadastrado',
      description:
        'novo@gav.com.br já é o e-mail de entrada. Se a validação de e-mail estiver ativa, o link de validação será enviado quando a conta for reativada.',
    })
  })
})

describe('emailHelpText (PP-419)', () => {
  const change =
    'É o e-mail de entrada do usuário. Um e-mail novo só passa a valer depois de confirmado pelo link enviado a ele.'
  it('criação: o e-mail de entrar', () => {
    expect(emailHelpText({ editing: false, loadedEmail: undefined, active: true })).toBe(
      'É o e-mail que o usuário vai usar para entrar.',
    )
  })
  it('conta sem e-mail (null ou vazio): cadastro; inativa, o link sai na reativação', () => {
    expect(emailHelpText({ editing: true, loadedEmail: null, active: true })).toBe(EMAIL_FILL_HELP)
    expect(emailHelpText({ editing: true, loadedEmail: ' ', active: true })).toBe(EMAIL_FILL_HELP)
    expect(emailHelpText({ editing: true, loadedEmail: null, active: false })).toBe(
      'O e-mail passa a valer na hora. Se a validação de e-mail estiver ativa, o link de validação será enviado quando a conta for reativada.',
    )
  })
  it('com e-mail, ou `email` ausente (carregando / API que o omite): a ajuda da troca', () => {
    expect(emailHelpText({ editing: true, loadedEmail: 'a@gav.com.br', active: true })).toBe(change)
    expect(emailHelpText({ editing: true, loadedEmail: undefined, active: true })).toBe(change)
  })
})

describe('emailSaveNotice', () => {
  it('um aviso só: troca pendente, cadastro ou mudança só de caixa', () => {
    expect(
      emailSaveNotice({ pendingEmail: 'novo@gav.com.br' }, 'novo@gav.com.br', {
        email: 'a@gav.com.br',
      })?.title,
    ).toBe('Confirmação de e-mail enviada')
    expect(
      emailSaveNotice({ email: 'novo@gav.com.br' }, 'novo@gav.com.br', { email: null })?.title,
    ).toBe('E-mail cadastrado')
    expect(
      emailSaveNotice({ email: 'A@gav.com.br', active: true }, 'A@gav.com.br', {
        email: 'a@gav.com.br',
        emailVerified: false,
      })?.title,
    ).toBe('E-mail atualizado')
    expect(
      emailSaveNotice({ email: 'a@gav.com.br' }, undefined, { email: 'a@gav.com.br' }),
    ).toBeNull()
  })
})

describe('PROFILE_ASSIGNMENT_CODE_MESSAGES (PP-358)', () => {
  it('cobre arquivado, tipo incompatível e flag GAV em conta de parceiro, com o texto do catálogo', () => {
    expect(PROFILE_ASSIGNMENT_CODE_MESSAGES).toEqual({
      PROFILE_ARCHIVED: API_CODE_MESSAGES.PROFILE_ARCHIVED,
      PROFILE_KIND_MISMATCH: API_CODE_MESSAGES.PROFILE_KIND_MISMATCH,
      GAV_ONLY_FLAG_ON_PARTNER: API_CODE_MESSAGES.GAV_ONLY_FLAG_ON_PARTNER,
    })
  })
})
