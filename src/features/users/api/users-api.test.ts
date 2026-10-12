import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  createUser,
  deactivateUser,
  generateCandidatePassword,
  getUser,
  grantUserProfile,
  issueTemporaryPassword,
  listUsers,
  requirePasswordChange,
  updateUser,
} from './users-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('usersApi', () => {
  it('aplica perfil pelo endpoint compartilhado, incluindo expiração somente quando informada', () => {
    void grantUserProfile('user-1', 'profile-1')
    void grantUserProfile('user-1', 'profile-1', '2027-01-01T00:00:00Z')
    expect(apiRequest).toHaveBeenNthCalledWith(1, '/users/user-1/grants/from-profile', {
      method: 'POST',
      body: { profileId: 'profile-1' },
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/users/user-1/grants/from-profile', {
      method: 'POST',
      body: { profileId: 'profile-1', expiresAt: '2027-01-01T00:00:00Z' },
    })
  })

  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('mapeia as rotas de consulta de usuários', () => {
    void listUsers()
    void getUser('user-id-123')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/users', { op: 'user.list' })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/users/user-id-123', { op: 'user.get' })
  })

  it('serializa passwordStatus (PP-294, revisão da PR #119, achado 7)', () => {
    void listUsers({ passwordStatus: 'temporary' })
    void listUsers({ passwordStatus: 'required' })
    void listUsers()

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/users?passwordStatus=temporary', {
      op: 'user.list',
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/users?passwordStatus=required', {
      op: 'user.list',
    })
    // Omitido: nenhum `?` sobra na URL, não um `passwordStatus=` vazio.
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/users', { op: 'user.list' })
  })

  it('mapeia criação, atualização e desativação de usuários', () => {
    const createInput = {
      login: 'operator@example.com',
      password: 'Password123!',
      roleId: 'role-uuid-1',
      name: 'Maria Silva',
      email: 'maria@example.com',
    }
    const updateInput = {
      name: 'Maria Silva Santos',
      active: false,
    }

    void createUser(createInput)
    void updateUser('user-id-123', updateInput)
    void deactivateUser('user-id-123')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/users', {
      op: 'user.create',
      method: 'POST',
      body: createInput,
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/users/user-id-123', {
      op: 'user.update',
      method: 'PATCH',
      body: updateInput,
    })
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/users/user-id-123', {
      op: 'user.deactivate',
      method: 'DELETE',
    })
  })

  it('mapeia as ações de senha (PP-46)', () => {
    void requirePasswordChange('user-id-123')
    void issueTemporaryPassword('user-id-123')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/users/user-id-123/password-reset', {
      op: 'user.requirePasswordChange',
      method: 'POST',
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/users/user-id-123/temporary-password', {
      op: 'user.issueTemporaryPassword',
      method: 'POST',
    })
  })

  it('o gerador de senha pede no-store: a credencial não fica no cache HTTP', () => {
    void generateCandidatePassword()
    expect(apiRequest).toHaveBeenCalledWith('/password-generator', {
      op: 'user.passwordGenerator',
      cache: 'no-store',
    })
  })
})
