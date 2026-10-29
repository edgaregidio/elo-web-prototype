import { describe, expect, it } from 'vitest'
import { describeApiError } from '../../lib/api/describe-api-error'
import { httpError } from '../../lib/errors/factory'
import {
  additionalGrantErrorMessages,
  profileSwitchErrorMessages,
  revokeGrantErrorMessages,
} from './grant-errors'
import { namedPermissionLabel } from '../auth/permissions/permission-catalog'

const labelOf = (name: string) => namedPermissionLabel(name)

function conflict(code: string, permissions?: unknown) {
  return httpError('user.update', 409, {
    technicalMessage: 'boom',
    code,
    responseBody: { code, permissions },
  })
}

function describe409(error: unknown, byCode: Partial<Record<string, string>>) {
  return describeApiError(error, { byCode, fallback: 'fallback' })
}

describe('grant-errors', () => {
  it('PERMISSION_COVERED_BY_PROFILE nomeia as permissões cobertas, sem código', () => {
    const error = conflict('PERMISSION_COVERED_BY_PROFILE', ['canManageUsers'])
    const text = describe409(error, additionalGrantErrorMessages(error, labelOf))
    expect(text).toContain('Gerenciar usuários')
    expect(text).toMatch(/perfil/i)
    expect(text).not.toMatch(/canManageUsers|PERMISSION_/)
  })

  it('PERMISSION_PREREQUISITE_MISSING pede as permissões exigidas', () => {
    const error = conflict('PERMISSION_PREREQUISITE_MISSING', ['canReadQrCodeAndCode'])
    const text = describe409(error, additionalGrantErrorMessages(error, labelOf))
    expect(text).toContain('Ler QR Code e código')
    expect(text).not.toMatch(/canReadQrCodeAndCode/)
  })

  it('corpo sem lista: mensagem genérica, sem inventar nomes', () => {
    const error = conflict('PERMISSION_COVERED_BY_PROFILE')
    const text = describe409(error, additionalGrantErrorMessages(error, labelOf))
    expect(text).toMatch(/perfil/i)
    expect(text).not.toContain('undefined')
  })

  it('flag desconhecida no corpo é ignorada em vez de aparecer crua', () => {
    const error = conflict('PERMISSION_COVERED_BY_PROFILE', ['canInventSomething'])
    const text = describe409(error, additionalGrantErrorMessages(error, labelOf))
    expect(text).not.toContain('canInventSomething')
  })

  it('PP-473: flag desconhecida da build é nomeada pelo catálogo da API, quando ele a traz', () => {
    const error = conflict('PERMISSION_COVERED_BY_PROFILE', ['canInventSomething'])
    const labelOf = (name: string) => (name === 'canInventSomething' ? 'Inventar algo' : name)
    const text = describe409(error, additionalGrantErrorMessages(error, labelOf))
    expect(text).toContain('Inventar algo')
    expect(text).not.toContain('canInventSomething')
  })

  it('PARTNER_PERMISSIONS_FIXED explica que parceiro segue o perfil', () => {
    const error = httpError('user.update', 403, {
      technicalMessage: 'x',
      code: 'PARTNER_PERMISSIONS_FIXED',
    })
    expect(describe409(error, additionalGrantErrorMessages(error, labelOf))).toMatch(/parceiro/i)
  })

  it('revogar: PERMISSION_REQUIRED_BY_GRANTED lista as que dependem', () => {
    const error = conflict('PERMISSION_REQUIRED_BY_GRANTED', ['canIssueVouchers'])
    const text = describe409(error, revokeGrantErrorMessages(error, labelOf))
    expect(text).toContain('Emitir vouchers')
    expect(text).toMatch(/revogue/i)
  })

  it('trocar de perfil: lista as adicionais afetadas e manda revogá-las antes', () => {
    const error = conflict('PERMISSION_REQUIRED_BY_GRANTED', ['canIssueVouchers', 'canViewAudit'])
    const text = describe409(error, profileSwitchErrorMessages(error, labelOf))
    expect(text).toContain('Emitir vouchers')
    expect(text).toContain('Ver trilha de auditoria')
    expect(text).toMatch(/nada foi alterado/i)
    expect(text).not.toMatch(/PERMISSION_|canIssueVouchers/)
  })
})
