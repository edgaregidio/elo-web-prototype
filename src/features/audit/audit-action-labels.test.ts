import { describe, expect, it } from 'vitest'
import {
  AUDIT_ENTITIES,
  auditEntityRoute,
  describeAuditAction,
  describeAuditEntity,
} from './audit-action-labels'

describe('audit-action-labels', () => {
  it('as ações de usuário que a API grava têm rótulo em pt-BR', () => {
    for (const action of [
      'user.refresh_token_reused',
      'user.permissions_granted',
      'user.permission_revoked',
      'user.email_changed',
      'user.email_set_by_admin',
      'user.email_change_requested',
    ]) {
      expect(describeAuditAction(action)).not.toBe(action)
    }
  })

  it('cada entidade do filtro tem um rótulo distinto', () => {
    const labels = AUDIT_ENTITIES.map(describeAuditEntity)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('usuário leva à rota canônica /usuarios/:id', () => {
    expect(auditEntityRoute('User', 'u1')).toBe('/usuarios/u1')
  })
})
