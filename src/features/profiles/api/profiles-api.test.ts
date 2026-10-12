import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'
import {
  archiveProfile,
  createProfile,
  getProfile,
  listProfiles,
  updateProfile,
} from './profiles-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('profilesApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('usa o contrato da PP-47 para consulta e escrita', () => {
    const draft = {
      name: 'FINANCEIRO',
      label: 'Financeiro',
      description: 'Revisa extratos.',
      kind: 'gav' as const,
      permissions: ['canReviewStatements'] as PermissionFlag[],
    }
    void listProfiles()
    void getProfile('profile-id')
    void createProfile(draft)
    void updateProfile('profile-id', { label: draft.label })
    void archiveProfile('profile-id')
    expect(apiRequest).toHaveBeenNthCalledWith(1, '/profiles')
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/profiles/profile-id')
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/profiles', { method: 'POST', body: draft })
    expect(apiRequest).toHaveBeenNthCalledWith(4, '/profiles/profile-id', {
      method: 'PATCH',
      body: { label: draft.label },
    })
    expect(apiRequest).toHaveBeenNthCalledWith(5, '/profiles/profile-id/archive', {
      method: 'POST',
    })
  })
})
