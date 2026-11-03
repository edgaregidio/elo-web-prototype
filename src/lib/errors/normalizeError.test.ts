import { describe, expect, it } from 'vitest'
import { normalizeError } from './normalizeError'
import { AppError } from './AppError'
import { httpError, networkError, timeoutError } from './factory'
import { getErrorMessage } from './getErrorMessage'
import { API_CODE_MESSAGES } from './sharedMessages'
import { OPERATION_MESSAGES } from './operationMessages'

describe('normalizeError — classificação por status', () => {
  it.each([
    [400, 'VALIDATION'],
    [401, 'AUTH'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT'],
    [422, 'VALIDATION'],
    [429, 'RATE_LIMIT'],
    [500, 'SERVER'],
    [502, 'SERVER'],
    [503, 'SERVER'],
  ] as const)('status %i vira kind %s', (status, kind) => {
    const source = httpError('voucher.list', status, { technicalMessage: 'falha técnica' })
    const result = normalizeError(source)
    expect(result.kind).toBe(kind)
    expect(result.status).toBe(status)
  })

  it('timeout vira kind NETWORK', () => {
    const source = timeoutError('voucher.list', 15000)
    const result = normalizeError(source)
    expect(result.kind).toBe('NETWORK')
    expect(result.status).toBeUndefined()
  })

  it('erro de rede vira kind NETWORK', () => {
    const source = networkError('voucher.list', new TypeError('Network request failed'))
    const result = normalizeError(source)
    expect(result.kind).toBe('NETWORK')
  })
})

describe('normalizeError — passagem e desconhecido', () => {
  it('um AppError já normalizado é retornado sem reconstruir', () => {
    const original = new AppError({ kind: 'SERVER', message: 'já normalizado' })
    expect(normalizeError(original)).toBe(original)
  })

  it('erro totalmente desconhecido vira kind UNKNOWN com mensagem genérica', () => {
    const result = normalizeError(new Error('detalhe interno do stack trace'))
    expect(result.kind).toBe('UNKNOWN')
    expect(result.message).not.toContain('detalhe interno do stack trace')
    expect(result.details).toContain('detalhe interno do stack trace')
  })

  it('um valor lançado que nem é Error também vira AppError seguro', () => {
    const result = normalizeError('string qualquer lançada')
    expect(result.kind).toBe('UNKNOWN')
    expect(result.message).not.toBe('string qualquer lançada')
  })
})

describe('normalizeError — códigos de senha (PP-202)', () => {
  // Cada código com o status e uma rota de onde ele sai de verdade: o texto vem
  // do `code`, nunca do genérico do status nem do texto por operação.
  it.each([
    ['auth.changePassword', 422, 'CURRENT_PASSWORD_INVALID', 'VALIDATION'],
    ['auth.changePassword', 422, 'PASSWORD_UNCHANGED', 'VALIDATION'],
    ['auth.changePassword', 400, 'PASSWORD_CONFIRMATION_MISMATCH', 'VALIDATION'],
    ['auth.passwordResetConfirm', 400, 'PASSWORD_CONFIRMATION_MISMATCH', 'VALIDATION'],
    ['user.update', 422, 'CANNOT_RESET_OWN_PASSWORD', 'VALIDATION'],
    ['user.requirePasswordChange', 422, 'CANNOT_RESET_OWN_PASSWORD', 'VALIDATION'],
    ['user.issueTemporaryPassword', 422, 'CANNOT_RESET_OWN_PASSWORD', 'VALIDATION'],
    ['user.list', 403, 'PASSWORD_CHANGE_REQUIRED', 'FORBIDDEN'],
  ] as const)('%s %i %s → kind %s, texto do catálogo', (op, status, code, kind) => {
    const result = normalizeError(httpError(op, status, { technicalMessage: 'falha', code }))
    expect(result.kind).toBe(kind)
    expect(result.code).toBe(code)
    expect(getErrorMessage(result)).toBe(API_CODE_MESSAGES[code])
  })

  it('403 PASSWORD_CHANGE_REQUIRED deixa de cair no genérico do 403', () => {
    const result = normalizeError(
      httpError('user.list', 403, { technicalMessage: 'falha', code: 'PASSWORD_CHANGE_REQUIRED' }),
    )
    expect(getErrorMessage(result)).toBe('É preciso definir uma nova senha para continuar.')
    expect(getErrorMessage(result)).not.toBe('Você não tem permissão para fazer isso.')
  })
})

describe('normalizeError — troca voluntária de senha (PP-748)', () => {
  it('429 de auth.changePassword tem texto de usuário (o do status), nunca o técnico', () => {
    const result = normalizeError(
      httpError('auth.changePassword', 429, { technicalMessage: 'ThrottlerException: Too Many' }),
    )
    expect(result.kind).toBe('RATE_LIMIT')
    expect(getErrorMessage(result)).toBe(
      'Muitas tentativas em pouco tempo. Aguarde um instante e tente de novo.',
    )
    expect(getErrorMessage(result)).not.toMatch(/Throttler|Too Many|429/)
  })
})

describe('normalizeError — validação de e-mail (PP-248)', () => {
  // Cada código com o status e a rota de onde ele sai de verdade (PP-247).
  it.each([
    ['auth.emailVerificationConfirm', 400, 'EMAIL_VERIFICATION_TOKEN_INVALID', 'VALIDATION'],
    ['auth.emailVerificationConfirm', 400, 'EMAIL_VERIFICATION_TOKEN_USED', 'VALIDATION'],
    ['auth.emailVerificationConfirm', 400, 'EMAIL_VERIFICATION_TOKEN_EXPIRED', 'VALIDATION'],
    ['auth.emailVerificationConfirm', 400, 'EMAIL_VERIFICATION_TOKEN_SUPERSEDED', 'VALIDATION'],
    ['auth.emailVerificationConfirm', 400, 'EMAIL_VERIFICATION_ADDRESS_CHANGED', 'VALIDATION'],
    ['auth.emailVerificationRequest', 422, 'EMAIL_VERIFICATION_NO_EMAIL', 'VALIDATION'],
    ['auth.emailVerificationRequest', 409, 'EMAIL_ALREADY_VERIFIED', 'CONFLICT'],
  ] as const)('%s %i %s → kind %s, texto do catálogo', (op, status, code, kind) => {
    const result = normalizeError(
      httpError(op, status, { technicalMessage: 'Bad Request Exception', code }),
    )
    expect(result.kind).toBe(kind)
    expect(result.code).toBe(code)
    expect(getErrorMessage(result)).toBe(API_CODE_MESSAGES[code])
    expect(result.message).not.toContain('Exception')
  })

  it('429 do pedido de link (sem code): o texto da operação, não o genérico', () => {
    const result = normalizeError(
      httpError('auth.emailVerificationRequest', 429, { technicalMessage: 'ThrottlerException' }),
    )
    expect(result.kind).toBe('RATE_LIMIT')
    expect(result.message).toContain('links de validação')
  })

  it('400 sem code da confirmação: link inválido, não "dados não aceitos"', () => {
    const result = normalizeError(
      httpError('auth.emailVerificationConfirm', 400, {
        technicalMessage: 'token must be a string',
      }),
    )
    expect(result.message).toContain('Este link de validação não é válido')
    expect(result.message).not.toContain('token must be')
  })
})

describe('normalizeError — e-mail como credencial (PP-250)', () => {
  // Cada código com o status e a rota de onde ele sai de verdade.
  it.each([
    ['user.create', 409, 'EMAIL_TAKEN', 'CONFLICT'],
    ['user.update', 409, 'EMAIL_TAKEN', 'CONFLICT'],
    ['auth.emailVerificationConfirm', 409, 'EMAIL_TAKEN', 'CONFLICT'],
    ['user.create', 400, 'LOGIN_EMAIL_MISMATCH', 'VALIDATION'],
    ['auth.me', 400, 'EMAIL_CHANGE_NOT_SELF_SERVICE', 'VALIDATION'],
    ['user.update', 409, 'EMAIL_CHANGE_UNAVAILABLE', 'CONFLICT'],
  ] as const)('%s %i %s → kind %s, texto do catálogo', (op, status, code, kind) => {
    const result = normalizeError(
      httpError(op, status, { technicalMessage: 'Conflict Exception: a@b.com', code }),
    )
    expect(result.kind).toBe(kind)
    expect(result.code).toBe(code)
    expect(getErrorMessage(result)).toBe(API_CODE_MESSAGES[code])
    expect(result.message).not.toContain('Exception')
    expect(result.message).not.toContain('a@b.com')
  })

  it('409 sem code na criação de usuário: fala do e-mail em uso (o login é o e-mail)', () => {
    const result = normalizeError(httpError('user.create', 409, { technicalMessage: 'x' }))
    expect(getErrorMessage(result)).toBe('Este e-mail já está em uso por outra conta.')
  })
})

describe('normalizeError — revogação lógica de concessão (PP-384/PP-385)', () => {
  it('404 ao revogar: a concessão já estava revogada, não "não encontrado" genérico', () => {
    const result = normalizeError(
      httpError('user.revokeGrant', 404, {
        technicalMessage: 'NotFoundException: no grant canManageUsers',
      }),
    )
    expect(result.kind).toBe('NOT_FOUND')
    expect(result.message).toBe('Esta concessão já tinha sido revogada. A lista foi atualizada.')
    expect(result.message).not.toContain('Exception')
  })

  it('404 ao LISTAR concessões segue no texto genérico do status', () => {
    const result = normalizeError(httpError('user.listGrants', 404, { technicalMessage: 'x' }))
    expect(result.message).not.toContain('revogada')
    expect(result.message.trim().length).toBeGreaterThan(0)
  })
})

describe('normalizeError — validação de vouchers (PP-555)', () => {
  it.each([
    ['validation.read', 400, 'VALIDATION', 'Não foi possível ler este voucher'],
    ['validation.read', 403, 'FORBIDDEN', 'não tem permissão para ler vouchers'],
    ['validation.read', 429, 'RATE_LIMIT', 'Muitas leituras em sequência'],
    ['validation.consume', 400, 'VALIDATION', 'Não foi possível confirmar a baixa'],
    ['validation.consume', 403, 'FORBIDDEN', 'não tem permissão para dar baixa'],
    ['validation.consume', 413, 'VALIDATION', 'O pedido de baixa é grande demais'],
    ['validation.consume', 429, 'RATE_LIMIT', 'Muitas baixas em sequência'],
  ] as const)('%s %i: texto da operação, sem texto técnico', (op, status, kind, trecho) => {
    const result = normalizeError(
      httpError(op, status, { technicalMessage: 'ThrottlerException POST /validations 413' }),
    )
    expect(result.kind).toBe(kind)
    expect(result.message).toContain(trecho)
    expect(result.message).not.toMatch(/Exception|POST|\/validations|\b(400|403|413|429)\b/)
  })

  it('os 403 de leitura e de baixa são textos distintos', () => {
    const leitura = normalizeError(httpError('validation.read', 403, { technicalMessage: 'x' }))
    const baixa = normalizeError(httpError('validation.consume', 403, { technicalMessage: 'x' }))
    expect(leitura.message).not.toBe(baixa.message)
  })

  it('413 de baixa tem texto próprio; em outra rota segue o genérico', () => {
    const baixa = normalizeError(httpError('validation.consume', 413, { technicalMessage: 'x' }))
    const outra = normalizeError(httpError('voucher.list', 413, { technicalMessage: 'x' }))
    expect(baixa.message).not.toBe(outra.message)
  })
})

describe('normalizeError — preferência de notificação bloqueada (PP-89)', () => {
  it('400 NOTIFICATION_PREFERENCE_LOCKED vira VALIDATION com o texto do catálogo', () => {
    const result = normalizeError(
      httpError('notification.updatePreferences', 400, {
        technicalMessage: 'IN_APP of STATEMENT_REJECTED is locked',
        code: 'NOTIFICATION_PREFERENCE_LOCKED',
      }),
    )

    expect(result.kind).toBe('VALIDATION')
    expect(result.code).toBe('NOTIFICATION_PREFERENCE_LOCKED')
    expect(getErrorMessage(result)).toBe(API_CODE_MESSAGES.NOTIFICATION_PREFERENCE_LOCKED)
    expect(result.message).not.toContain('STATEMENT_REJECTED')
  })

  it('400 sem código na escrita de preferências usa a mensagem da operação', () => {
    const result = normalizeError(
      httpError('notification.updatePreferences', 400, {
        technicalMessage: 'unknown type X',
      }),
    )
    expect(getErrorMessage(result)).toBe(OPERATION_MESSAGES['notification.updatePreferences'][400])
    expect(result.message).not.toContain('unknown type')
  })

  it('404 ao marcar lida usa a mensagem da operação', () => {
    const result = normalizeError(
      httpError('notification.markRead', 404, { technicalMessage: 'not found' }),
    )
    expect(getErrorMessage(result)).toBe(OPERATION_MESSAGES['notification.markRead'][404])
  })
})
