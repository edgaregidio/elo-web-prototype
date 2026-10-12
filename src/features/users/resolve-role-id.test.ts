import { describe, expect, it } from 'vitest'
import { resolveRoleId } from './resolve-role-id'

describe('resolveRoleId', () => {
  const roles = [{ id: 'role-id', name: 'GAV_CENTRAL' }]
  it('prioriza roleId e depois o objeto role', () => {
    expect(resolveRoleId({ roleId: 'explicit', role: 'GAV_CENTRAL' }, roles)).toBe('explicit')
    expect(resolveRoleId({ role: { id: 'embedded', name: 'GAV_CENTRAL' } }, roles)).toBe('embedded')
  })
  it('resolve nomes pelo catálogo sem enviar nomes como ids', () => {
    expect(resolveRoleId({ role: 'GAV_CENTRAL' }, roles)).toBe('role-id')
    expect(resolveRoleId({ role: 'UNKNOWN' }, roles)).toBe('')
    expect(resolveRoleId({ role: 'role-id' }, roles)).toBe('role-id')
    expect(resolveRoleId(undefined)).toBe('')
  })
})
