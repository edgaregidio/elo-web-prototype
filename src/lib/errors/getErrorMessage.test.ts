import { describe, expect, it } from 'vitest'
import { getErrorMessage } from './getErrorMessage'
import { normalizeError } from './normalizeError'
import { httpError } from './factory'
import {
  API_CODE_MESSAGES,
  CLIENT_CODE_MESSAGES,
  GENERIC_MESSAGE,
  STATUS_MESSAGES,
} from './sharedMessages'

describe('getErrorMessage — cadeia de resolução', () => {
  it('código de negócio conhecido tem precedência sobre tudo', () => {
    const source = httpError('statement.attach', 409, {
      technicalMessage: 'raw backend text',
      code: 'STATEMENT_ILLEGAL_TRANSITION',
    })
    const message = getErrorMessage(normalizeError(source))

    expect(message).toBe(
      'Esta ação não é permitida na situação atual do extrato. Atualize para ver a situação mais recente.',
    )
    expect(message).not.toContain('raw backend text')
  })

  it('USER_VERSION_CONFLICT (PP-240) resolve pelo código, não pela mensagem genérica de 409', () => {
    const source = httpError('user.update', 409, {
      technicalMessage: 'raw backend text',
      code: 'USER_VERSION_CONFLICT',
    })
    const message = getErrorMessage(normalizeError(source))

    expect(message).toBe(
      'Este usuário foi alterado por outra pessoa. Atualize a tela e tente de novo.',
    )
    expect(message).not.toContain('raw backend text')
  })

  it('401 SESSION_REVOKED (PP-295) resolve pelo código para o texto neutro, kind AUTH, sem vazar texto técnico', () => {
    const source = httpError('user.list', 401, {
      technicalMessage: 'Token has been revoked',
      code: 'SESSION_REVOKED',
    })
    const error = normalizeError(source)
    const message = getErrorMessage(error)

    expect(message).toBe(CLIENT_CODE_MESSAGES.SESSION_REVOKED)
    expect(error.kind).toBe('AUTH')
    expect(error.message).toBe(CLIENT_CODE_MESSAGES.SESSION_REVOKED)
    expect(message).not.toContain('Token has been revoked')
    expect(error.message).not.toContain('Token has been revoked')
  })

  it('código desconhecido cai para o próximo degrau, nunca aparece na tela', () => {
    const source = httpError('voucher.list', 422, {
      technicalMessage: 'x',
      code: 'CODIGO_QUE_NAO_EXISTE',
    })
    const message = getErrorMessage(normalizeError(source))

    expect(message).not.toContain('CODIGO_QUE_NAO_EXISTE')
    expect(message).toBe(STATUS_MESSAGES[422])
  })

  it('sem código, usa a mensagem por (operação, status) quando existe', () => {
    const source = httpError('user.create', 409, { technicalMessage: 'x' })
    const message = getErrorMessage(normalizeError(source))

    expect(message).toBe('Este e-mail já está em uso por outra conta.')
  })

  it('sem código e sem entrada por operação, cai no status', () => {
    const source = httpError('voucher.list', 404, { technicalMessage: 'x' })
    const message = getErrorMessage(normalizeError(source))

    expect(message).toBe(STATUS_MESSAGES[404])
  })

  it('listPreferences.put (PP-468) sem código: cai no genérico do status, sem texto técnico', () => {
    const source = httpError('listPreferences.put', 400, {
      technicalMessage: 'Bad Request Exception: columnOrder must be an array',
    })
    const message = getErrorMessage(normalizeError(source))

    expect(message).toBe(STATUS_MESSAGES[400])
    expect(message).not.toContain('Exception')
    expect(message).not.toContain('columnOrder')
  })

  it('erro totalmente desconhecido produz a mensagem genérica, nunca vazia', () => {
    const message = getErrorMessage(normalizeError(new Error('SyntaxError: Unexpected token <')))

    expect(message).toBe(GENERIC_MESSAGE)
    expect(message).not.toContain('SyntaxError')
    expect(message.length).toBeGreaterThan(0)
  })
})

describe('getErrorMessage — perfil e conta de parceiro (PP-358)', () => {
  it.each([
    ['user.update', 409, 'PROFILE_ARCHIVED', 'Este perfil foi arquivado e não pode ser atribuído.'],
    [
      'user.create',
      400,
      'PROFILE_KIND_MISMATCH',
      'Este perfil não é compatível com o tipo desta conta.',
    ],
    [
      'user.update',
      403,
      'PARTNER_PERMISSIONS_FIXED',
      'Contas de parceiro têm permissões fixas pelo perfil e não recebem concessões adicionais.',
    ],
    [
      'user.create',
      403,
      'GAV_ONLY_FLAG_ON_PARTNER',
      'Contas de parceiro não podem ter permissões exclusivas da GAV, nem pelo perfil nem por concessão. Nada foi gravado.',
    ],
    [
      'user.update',
      403,
      'GAV_ONLY_FLAG_ON_PARTNER',
      'Contas de parceiro não podem ter permissões exclusivas da GAV, nem pelo perfil nem por concessão. Nada foi gravado.',
    ],
  ] as const)(
    '%s %i %s: o código vence o texto do status, sem vazar o texto do servidor',
    (op, status, code, expected) => {
      const message = getErrorMessage(
        normalizeError(httpError(op, status, { technicalMessage: 'raw backend text', code })),
      )

      expect(message).toBe(expected)
      expect(message).not.toBe(STATUS_MESSAGES[status])
      expect(message).not.toContain('raw backend text')
      expect(message).not.toContain(code)
    },
  )
})

describe('getErrorMessage — códigos alcançados pelo Partner Web (PP-545)', () => {
  it.each([
    ['voucher.get', 403, 'CODE_CONSUME_FORBIDDEN'],
    ['user.create', 400, 'TEMPORARY_PASSWORD_TOO_SHORT'],
    ['user.update', 400, 'EMAIL_REQUIRED'],
    ['user.update', 400, 'EMAIL_CHANGE_CONFLICTING_INTENT'],
    ['auth.me', 401, 'SESSION_INACTIVE'],
    ['auth.passwordResetConfirm', 400, 'PASSWORD_RESET_TOKEN_INVALID'],
    ['statement.attach', 409, 'STATEMENT_ATTACHMENT_EXISTS'],
    ['statement.attach', 403, 'STATEMENT_ATTACHMENT_FORBIDDEN'],
    ['statement.attach', 422, 'STATEMENT_ATTACHMENT_KEY_OUT_OF_SCOPE'],
    ['voucher.export', 422, 'VOUCHER_EXPORT_ROW_LIMIT_EXCEEDED'],
    ['account.export', 422, 'ACCOUNT_EXPORT_ROW_LIMIT_EXCEEDED'],
  ] as const)(
    '%s %i %s: o código vence o status, sem vazar o texto técnico nem o próprio código',
    (op, status, code) => {
      const message = getErrorMessage(
        normalizeError(httpError(op, status, { technicalMessage: 'raw backend text', code })),
      )

      expect(message).toBe(API_CODE_MESSAGES[code])
      expect(message).not.toBe(STATUS_MESSAGES[status])
      expect(message).not.toContain('raw backend text')
      expect(message).not.toContain(code)
    },
  )
})
