import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import GavUserPage from './GavUserPage'
import { getUser, updateUser } from '../features/users/api/users-api'
import {
  grantUserPermissions,
  grantUserProfile,
  listUserGrants,
  removeUserMembership,
  revokeUserPermission,
  setUserCities,
} from '../features/users/api/user-access-api'

const routerMocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  useParams: vi.fn(() => ({ userId: 'gav-user-1' })),
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...actual,
    useNavigate: () => routerMocks.navigate,
    useParams: routerMocks.useParams,
  }
})

vi.mock('../features/profiles/api/profiles-api', () => ({
  listProfiles: vi.fn(() =>
    Promise.resolve([
      {
        id: 'role-gav',
        name: 'GAV_CENTRAL',
        label: 'Central GAV',
        description: 'Central',
        kind: 'gav',
        immutable: false,
        permissions: ['canManageUsers'],
      },
    ]),
  ),
}))

vi.mock('../features/users/api/users-api', () => ({
  createUser: vi.fn(),
  updateUser: vi.fn(),
  getUser: vi.fn(),
}))

vi.mock('../features/users/api/user-access-api', () => ({
  grantUserPermissions: vi.fn(() => Promise.resolve([])),
  grantUserProfile: vi.fn(() => Promise.resolve([])),
  listBusinessUnits: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  listCompanies: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  listUserCities: vi.fn(() => Promise.resolve([])),
  listUserGrants: vi.fn(() => Promise.resolve([])),
  listUserMemberships: vi.fn(() => Promise.resolve([])),
  removeUserMembership: vi.fn(() => Promise.resolve()),
  revokeUserPermission: vi.fn(() => Promise.resolve()),
  setUserCities: vi.fn(),
  setUserMembership: vi.fn(),
}))

describe('GavUserPage — editar', () => {
  afterEach(() => {
    vi.clearAllMocks()
    routerMocks.useParams.mockReturnValue({ userId: 'gav-user-1' })
  })

  it('mostra o login imutável e não envia email nem login no PATCH', async () => {
    vi.mocked(getUser).mockResolvedValueOnce({
      id: 'gav-user-1',
      login: 'financeiro2@gav.com.br',
      name: 'Financeiro GAV',
      email: 'supervisor@gav.com.br',
      phone: '+55 11 99999-0000',
      appAccessEnabled: true,
      roleId: 'role-gav',
      role: { id: 'role-gav', name: 'GAV_CENTRAL', label: 'Central GAV' },
      permissions: [],
      establishmentId: null,
      establishment: null,
      active: true,
      createdAt: '2026-09-30T00:00:00.000Z',
      updatedAt: '2026-09-30T00:00:00.000Z',
    })
    vi.mocked(updateUser).mockResolvedValueOnce({
      id: 'gav-user-1',
      login: 'financeiro2@gav.com.br',
      name: 'Financeiro GAV Atualizado',
      email: 'supervisor@gav.com.br',
      phone: '+55 11 99999-0000',
      appAccessEnabled: true,
      roleId: 'role-gav',
      role: { id: 'role-gav', name: 'GAV_CENTRAL', label: 'Central GAV' },
      permissions: [],
      establishmentId: null,
      establishment: null,
      active: true,
      createdAt: '2026-09-30T00:00:00.000Z',
      updatedAt: '2026-09-30T00:00:00.000Z',
    })

    renderWithProviders(<GavUserPage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        capabilities: withCapabilities(),
      }),
    })

    expect(await screen.findByDisplayValue('supervisor@gav.com.br')).toBeDisabled()
    expect(screen.getByText(/Login \(imutável\):/)).toBeInTheDocument()
    expect(screen.getByText('financeiro2@gav.com.br')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Nome'), {
      target: { value: 'Financeiro GAV Atualizado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    const payload = vi.mocked(updateUser).mock.calls[0][1]
    expect(payload).not.toHaveProperty('email')
    expect(payload).not.toHaveProperty('login')
    expect(payload).toEqual(
      expect.objectContaining({
        name: 'Financeiro GAV Atualizado',
        roleId: 'role-gav',
        active: true,
      }),
    )
  })

  it('aplica perfil, adiciona permissão e remove concessão usando as rotas de grants', async () => {
    vi.mocked(getUser).mockResolvedValue({
      id: 'gav-user-1',
      login: 'financeiro2@gav.com.br',
      name: 'Financeiro GAV',
      email: 'supervisor@gav.com.br',
      phone: null,
      appAccessEnabled: true,
      roleId: 'role-gav',
      role: { id: 'role-gav', name: 'GAV_CENTRAL', label: 'Central GAV' },
      permissions: [],
      establishmentId: null,
      establishment: null,
      active: true,
      createdAt: '2026-09-30T00:00:00.000Z',
      updatedAt: '2026-09-30T00:00:00.000Z',
    })
    vi.mocked(listUserGrants).mockResolvedValue([
      {
        permission: 'canManageUsers',
        channel: 'both',
        expiresAt: null,
        grantedVia: 'GAV_CENTRAL',
        grantedBy: 'pagana',
        effective: true,
      },
    ])

    renderWithProviders(<GavUserPage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        capabilities: withCapabilities(),
      }),
    })

    await screen.findByRole('option', { name: 'Central GAV' })
    fireEvent.change(screen.getByLabelText('Perfil para aplicar'), {
      target: { value: 'role-gav' },
    })
    const applyButton = screen.getByRole('button', { name: 'Conceder perfil' })
    await waitFor(() => expect(applyButton).not.toBeDisabled())
    fireEvent.click(applyButton)
    await waitFor(() =>
      expect(grantUserProfile).toHaveBeenCalledWith('gav-user-1', 'role-gav', undefined),
    )

    fireEvent.change(screen.getByLabelText('Permissão para adicionar'), {
      target: { value: 'canManageUsers' },
    })
    const addButton = screen.getByRole('button', { name: 'Conceder permissão' })
    await waitFor(() => expect(addButton).not.toBeDisabled())
    fireEvent.click(addButton)
    await waitFor(() =>
      expect(grantUserPermissions).toHaveBeenCalledWith('gav-user-1', {
        permissions: ['canManageUsers'],
        expiresAt: undefined,
      }),
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Remover Gerenciar usuários' }))
    await waitFor(() =>
      expect(revokeUserPermission).toHaveBeenCalledWith('gav-user-1', 'canManageUsers'),
    )
  })

  it('formata o campo datetime-local em ISO string ao aplicar perfil com data de expiração', async () => {
    vi.mocked(getUser).mockResolvedValue({
      id: 'gav-user-1',
      login: 'financeiro2@gav.com.br',
      name: 'Financeiro GAV',
      email: 'supervisor@gav.com.br',
      phone: null,
      appAccessEnabled: true,
      roleId: 'role-gav',
      role: { id: 'role-gav', name: 'GAV_CENTRAL', label: 'Central GAV' },
      permissions: [],
      establishmentId: null,
      establishment: null,
      active: true,
      createdAt: '2026-09-30T00:00:00.000Z',
      updatedAt: '2026-09-30T00:00:00.000Z',
    })

    renderWithProviders(<GavUserPage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        capabilities: withCapabilities(),
      }),
    })

    await screen.findByRole('option', { name: 'Central GAV' })
    fireEvent.change(screen.getByLabelText('Perfil para aplicar'), {
      target: { value: 'role-gav' },
    })
    fireEvent.change(screen.getByLabelText('Expiração do perfil'), {
      target: { value: '2026-10-15T14:30' },
    })

    const applyButton = screen.getByRole('button', { name: 'Conceder perfil' })
    fireEvent.click(applyButton)

    await waitFor(() =>
      expect(grantUserProfile).toHaveBeenCalledWith(
        'gav-user-1',
        'role-gav',
        new Date('2026-10-15T14:30').toISOString(),
      ),
    )
  })

  it('salva limpeza de cidades e remoção de vínculo do usuário', async () => {
    vi.mocked(getUser).mockResolvedValue({
      id: 'gav-user-1',
      login: 'financeiro2@gav.com.br',
      name: 'Financeiro GAV',
      email: 'supervisor@gav.com.br',
      phone: null,
      appAccessEnabled: true,
      roleId: 'role-gav',
      role: { id: 'role-gav', name: 'GAV_CENTRAL', label: 'Central GAV' },
      permissions: [],
      establishmentId: null,
      establishment: null,
      active: true,
      createdAt: '2026-09-30T00:00:00.000Z',
      updatedAt: '2026-09-30T00:00:00.000Z',
    })
    const accessApi = await import('../features/users/api/user-access-api')
    vi.mocked(accessApi.listUserMemberships).mockResolvedValue([
      {
        companyId: 'company-1',
        companyName: 'Empresa Um',
        allUnits: true,
        unitIds: [],
        active: true,
      },
    ])
    vi.mocked(accessApi.listUserCities).mockResolvedValue([
      { id: 'city-1', name: 'Goiânia', uf: 'GO' },
    ])
    vi.mocked(updateUser).mockResolvedValue({
      id: 'gav-user-1',
      login: 'financeiro2@gav.com.br',
      name: 'Financeiro GAV',
      email: 'supervisor@gav.com.br',
      phone: null,
      appAccessEnabled: true,
      roleId: 'role-gav',
      role: { id: 'role-gav', name: 'GAV_CENTRAL', label: 'Central GAV' },
      permissions: [],
      establishmentId: null,
      establishment: null,
      active: true,
      createdAt: '2026-09-30T00:00:00.000Z',
      updatedAt: '2026-09-30T00:00:00.000Z',
    })

    renderWithProviders(<GavUserPage />, {
      user: paganaUser({
        pagana: true,
        permissions: ['canManageUsers', 'canManageCompanyMembers'],
        capabilities: withCapabilities(),
      }),
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Remover Empresa Um' }))
    fireEvent.change(screen.getByLabelText('IDs de cidades explícitas (fallback técnico)'), {
      target: { value: '' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))

    await waitFor(() => expect(removeUserMembership).toHaveBeenCalledWith('gav-user-1', 'company-1'))
    await waitFor(() => expect(setUserCities).toHaveBeenCalledWith('gav-user-1', []))
  })
})
