import { describe, expect, it } from 'vitest'
import { ApiError } from './api-error'

describe('ApiError', () => {
  it('lê o `code` do corpo da resposta quando ele não vem explícito', () => {
    const error = new ApiError({
      message: 'A API respondeu com status 422',
      status: 422,
      responseBody: { code: 'SALES_UNIT_REQUIRED', message: 'sala obrigatória' },
    })

    expect(error.code).toBe('SALES_UNIT_REQUIRED')
  })

  it('prefere o `code` explícito ao do corpo', () => {
    const error = new ApiError({
      message: 'x',
      status: 422,
      code: 'EXPLICITO',
      responseBody: { code: 'DO_CORPO' },
    })

    expect(error.code).toBe('EXPLICITO')
  })

  it('fica sem `code` quando o corpo não é um objeto com code', () => {
    expect(new ApiError({ message: 'x', status: 500, responseBody: 'html' }).code).toBeUndefined()
    expect(
      new ApiError({ message: 'x', status: 500, responseBody: { code: 1 } }).code,
    ).toBeUndefined()
    expect(new ApiError({ message: 'x' }).code).toBeUndefined()
  })

  it('reconhece o 403 de conta sem vínculo', () => {
    const semVinculo = new ApiError({
      message: 'x',
      status: 403,
      responseBody: { code: 'NO_ACTIVE_MEMBERSHIP', message: 'sem vínculo' },
    })
    const outro403 = new ApiError({
      message: 'x',
      status: 403,
      responseBody: { code: 'FORBIDDEN_ESTABLISHMENT', message: '...' },
    })
    const mesmoCodeOutroStatus = new ApiError({
      message: 'x',
      status: 422,
      responseBody: { code: 'NO_ACTIVE_MEMBERSHIP' },
    })

    expect(semVinculo.isNoActiveMembership).toBe(true)
    expect(semVinculo.isForbidden).toBe(true)
    expect(outro403.isNoActiveMembership).toBe(false)
    expect(mesmoCodeOutroStatus.isNoActiveMembership).toBe(false)
  })
})

describe('getters de troca de senha (PP-45)', () => {
  it('isPasswordChangeRequired = 403 + PASSWORD_CHANGE_REQUIRED', () => {
    const err = new ApiError({ message: 'x', status: 403, responseBody: { code: 'PASSWORD_CHANGE_REQUIRED', message: 'y' } })
    expect(err.isPasswordChangeRequired).toBe(true)
    expect(new ApiError({ message: 'x', status: 403 }).isPasswordChangeRequired).toBe(false)
  })

  it('isTemporaryPasswordExpired = 401 + TEMPORARY_PASSWORD_EXPIRED', () => {
    const err = new ApiError({ message: 'x', status: 401, responseBody: { code: 'TEMPORARY_PASSWORD_EXPIRED', message: 'y' } })
    expect(err.isTemporaryPasswordExpired).toBe(true)
    expect(new ApiError({ message: 'x', status: 401 }).isTemporaryPasswordExpired).toBe(false)
  })

  it('isPasswordResetTokenInvalid = 400 + PASSWORD_RESET_TOKEN_INVALID', () => {
    const err = new ApiError({ message: 'x', status: 400, responseBody: { code: 'PASSWORD_RESET_TOKEN_INVALID', message: 'y' } })
    expect(err.isPasswordResetTokenInvalid).toBe(true)
    expect(new ApiError({ message: 'x', status: 400 }).isPasswordResetTokenInvalid).toBe(false)
  })
})
