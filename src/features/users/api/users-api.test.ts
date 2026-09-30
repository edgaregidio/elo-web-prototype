import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  createUser,
  deactivateUser,
  getUser,
  grantUserProfile,
  listUsers,
  updateUser,
} from './users-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('usersApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('mapeia as rotas de consulta de usuários', () => {
    void listUsers()
    void getUser('user-id-123')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/users')
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/users/user-id-123')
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
      method: 'POST',
      body: createInput,
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/users/user-id-123', {
      method: 'PATCH',
      body: updateInput,
    })
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/users/user-id-123', {
      method: 'DELETE',
    })
  })

  it('aplica um perfil de permissões a um usuário existente', () => {
    void grantUserProfile('user-id-123', 'profile-id-456')

    expect(apiRequest).toHaveBeenCalledWith('/users/user-id-123/grants/from-profile', {
      method: 'POST',
      body: { profileId: 'profile-id-456' },
    })
  })
})
