import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import UserCreatePage from './UserCreatePage'
import { createUser, getUser, grantUserProfile, updateUser } from '../features/users/api/users-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

const routeParams = vi.hoisted(() => ({ userId: undefined as string | undefined }))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...actual,
    useNavigate: () => vi.fn(),
    useParams: () => routeParams,
  }
})

vi.mock('../features/roles/api/roles-api', () => ({
  listRoles: vi.fn(() =>
    Promise.resolve([
      { id: 'role-operator', name: 'PARTNER_OPERATOR', label: 'Operador de Balcão' },
      { id: 'role-admin', name: 'PARTNER_ADMIN', label: 'Administrador Parceiro' },
      { id: 'role-central', name: 'GAV_CENTRAL', label: 'GAV Central' },
    ]),
  ),
}))

vi.mock('../features/users/api/users-api', () => ({
  createUser: vi.fn(),
  updateUser: vi.fn(),
  getUser: vi.fn(),
  grantUserProfile: vi.fn(),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  getEstablishment: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

async function preencherECriar() {
  await screen.findByText('Operador de Balcão')
  fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
    target: { value: 'Ana Operadora' },
  })
  fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
    target: { value: 'ana@gav.com.br' },
  })
  fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
    target: { value: 'senha-forte-123' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
  await waitFor(() => expect(createUser).toHaveBeenCalledTimes(1))
}

describe('UserCreatePage — criar', () => {
  afterEach(() => {
    routeParams.userId = undefined
    vi.clearAllMocks()
  })

  // `POST /users` responde 409 quando o login já existe (users.controller);
  // o operador precisa saber que é ISSO, não "tente de novo".
  it('409 diz que o login já está em uso', async () => {
    vi.mocked(createUser).mockRejectedValueOnce(
      new ApiError({
        message: 'A API respondeu com status 409',
        status: 409,
        serverMessage: 'Login "ana@gav.com.br" is already taken',
      }),
    )

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
        capabilities: withCapabilities(),
      }),
    })

    await preencherECriar()

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao criar',
        expect.stringMatching(/já está em uso/i),
      ),
    )
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('403 fala de permissão, não de falha genérica', async () => {
    vi.mocked(createUser).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 403', status: 403 }),
    )

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
        capabilities: withCapabilities(),
      }),
    })

    await preencherECriar()

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao criar',
        expect.stringMatching(/permissão/i),
      ),
    )
  })

  it('envia telefone e acesso ao app, sem expor perfis GAV', async () => {
    vi.mocked(createUser).mockResolvedValueOnce({ id: 'new-user' } as never)

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
        capabilities: withCapabilities(),
      }),
    })

    await screen.findByText('Operador de Balcão')
    expect(screen.queryByText('GAV Central')).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('+55 11 99999-9999'), {
      target: { value: '+55 11 99999-9999' },
    })
    const appAccessSwitch = screen.getByRole('switch', { name: /alternar acesso ao aplicativo/i })
    expect(appAccessSwitch).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(appAccessSwitch)
    expect(appAccessSwitch).toHaveAttribute('aria-checked', 'false')
    await preencherECriar()

    expect(vi.mocked(createUser).mock.calls[0][0]).toEqual(
      expect.objectContaining({
        establishmentId: 'est-1',
        phone: '+55 11 99999-9999',
        appAccessEnabled: false,
      }),
    )
  })

  it('exige a seleção de parceiro para administrador mestre', async () => {
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    await screen.findByText('Operador de Balcão')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
      target: { value: 'ana@gav.com.br' },
    })
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'senha-forte-123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro de validação',
        'Selecione o parceiro do usuário.',
      ),
    )
    expect(createUser).not.toHaveBeenCalled()
  })
})

describe('UserCreatePage — editar', () => {
  afterEach(() => {
    routeParams.userId = undefined
    vi.clearAllMocks()
  })

  it('aplica as concessões do novo perfil quando o perfil parceiro muda', async () => {
    routeParams.userId = 'user-1'
    vi.mocked(getUser).mockResolvedValueOnce({
      id: 'user-1',
      login: 'ana@gav.com.br',
      name: 'Ana Operadora',
      email: 'ana@gav.com.br',
      phone: '+55 11 99999-9999',
      appAccessEnabled: true,
      roleId: 'role-operator',
      role: { id: 'role-operator', name: 'PARTNER_OPERATOR', label: 'Operador de Balcão' },
      permissions: [],
      establishmentId: 'est-1',
      establishment: { id: 'est-1', name: 'Parceiro Um' },
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    vi.mocked(updateUser).mockResolvedValueOnce({
      id: 'user-1',
      login: 'ana@gav.com.br',
      name: 'Ana Operadora',
      email: 'ana@gav.com.br',
      phone: '+55 11 99999-9999',
      appAccessEnabled: true,
      roleId: 'role-admin',
      role: { id: 'role-admin', name: 'PARTNER_ADMIN', label: 'Administrador Parceiro' },
      permissions: [],
      establishmentId: 'est-1',
      establishment: { id: 'est-1', name: 'Parceiro Um' },
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    vi.mocked(grantUserProfile).mockResolvedValueOnce(undefined)

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    await screen.findByText('Operador de Balcão')
    fireEvent.click(screen.getByText('Administrador Parceiro'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(grantUserProfile).toHaveBeenCalledWith('user-1', 'role-admin'))
  })
})
