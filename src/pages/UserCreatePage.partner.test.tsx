import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { notify } from '../components/@core/CustomToast'
import { ApiError } from '../lib/api/api-error'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { listRoles } from '../features/roles/api/roles-api'
import { createUser, getUser, grantUserProfile, updateUser } from '../features/users/api/users-api'
import UserCreatePage from './UserCreatePage'

const routerMocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  useParams: vi.fn(() => ({})),
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...actual,
    useNavigate: () => routerMocks.navigate,
    useParams: routerMocks.useParams,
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
  getUser: vi.fn(),
  grantUserProfile: vi.fn(),
  updateUser: vi.fn(),
  generateCandidatePassword: vi.fn(),
  requirePasswordChange: vi.fn(),
  issueTemporaryPassword: vi.fn(),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(() => Promise.resolve({ id: 'est-1', name: 'Parceiro Um' })),
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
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

function loadedPartnerUser(roleId = 'role-operator', overrides = {}) {
  const roleName = roleId === 'role-admin' ? 'PARTNER_ADMIN' : 'PARTNER_OPERATOR'
  const roleLabel = roleId === 'role-admin' ? 'Administrador Parceiro' : 'Operador de Balcão'
  return {
    id: 'user-1',
    login: 'ana@gav.com.br',
    name: 'Ana Operadora',
    email: 'ana@gav.com.br',
    phone: '+55 11 99999-9999',
    appAccessEnabled: true,
    roleId,
    role: { id: roleId, name: roleName, label: roleLabel },
    permissions: [],
    establishmentId: 'est-1',
    establishment: { id: 'est-1', name: 'Parceiro Um' },
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('UserCreatePage — criar', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.mocked(updateUser).mockReset()
    vi.mocked(grantUserProfile).mockReset()
    vi.mocked(getUser).mockReset()
    routerMocks.useParams.mockReturnValue({})
  })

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
        'Revise os campos destacados.',
      ),
    )
    expect(createUser).not.toHaveBeenCalled()
  })
})

describe('UserCreatePage — editar', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.mocked(updateUser).mockReset()
    vi.mocked(grantUserProfile).mockReset()
    vi.mocked(getUser).mockReset()
    routerMocks.useParams.mockReturnValue({})
  })

  it('mantém e-mail somente-leitura e não envia email nem login no PATCH', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValueOnce(
      loadedPartnerUser('role-operator', {
        login: 'financeiro2@mundolugano.com.br',
        name: 'Financeiro Mundo Lugano',
        email: 'supervisor.parque@mundolugano.com.br',
        phone: '+55 54 99999-0000',
      }),
    )
    vi.mocked(updateUser).mockResolvedValueOnce(loadedPartnerUser())

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
        capabilities: withCapabilities(),
      }),
    })

    const emailInput = await screen.findByDisplayValue('supervisor.parque@mundolugano.com.br')
    expect(emailInput).toBeDisabled()
    expect(screen.getByLabelText('Login')).toBeDisabled()

    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Financeiro Mundo Lugano Atualizado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(updateUser).toHaveBeenCalledWith('user-1', expect.any(Object))
    const payload = vi.mocked(updateUser).mock.calls[0][1]
    expect(payload).not.toHaveProperty('email')
    expect(payload).not.toHaveProperty('login')
    expect(payload).toEqual(
      expect.objectContaining({
        name: 'Financeiro Mundo Lugano Atualizado',
      }),
    )
  })

  it('permite preencher e-mail ausente de usuário legado sem enviar login no PATCH', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-legacy' })
    vi.mocked(getUser).mockResolvedValueOnce(
      loadedPartnerUser('role-operator', {
        id: 'user-legacy',
        login: 'operador.legado',
        name: 'Operador Legado',
        email: null,
        phone: null,
      }),
    )
    vi.mocked(updateUser).mockResolvedValueOnce(
      loadedPartnerUser('role-operator', { id: 'user-legacy' }),
    )

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
        capabilities: withCapabilities(),
      }),
    })

    const emailInput = await screen.findByLabelText('E-mail de contato')
    expect(emailInput).not.toBeDisabled()
    expect(emailInput).toHaveValue('')
    fireEvent.change(emailInput, {
      target: { value: 'operador.legado@mundolugano.com.br' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    const payload = vi.mocked(updateUser).mock.calls[0][1]
    expect(payload).toHaveProperty('email', 'operador.legado@mundolugano.com.br')
    expect(payload).not.toHaveProperty('login')
  })

  it.each([null, '', '   '])('permite salvar e-mail legado vazio (%j)', async (email) => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValueOnce(loadedPartnerUser('role-operator', { email }))
    vi.mocked(updateUser).mockResolvedValueOnce(loadedPartnerUser())
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
        capabilities: withCapabilities(),
      }),
    })
    expect(await screen.findByLabelText('E-mail de contato')).toBeEnabled()
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Nome atualizado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    const payload = vi.mocked(updateUser).mock.calls[0][1]
    expect(payload).not.toHaveProperty('email')
    expect(payload).not.toHaveProperty('login')
  })

  it('bloqueia e destaca e-mail inválido de usuário legado', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValueOnce(loadedPartnerUser('role-operator', { email: null }))
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
        capabilities: withCapabilities(),
      }),
    })
    const emailInput = await screen.findByLabelText('E-mail de contato')
    fireEvent.change(emailInput, { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(updateUser).not.toHaveBeenCalled()
    expect(emailInput).toHaveClass('border-red-300')
    expect(notify.error).toHaveBeenCalledWith('Erro de validação', 'Informe um e-mail válido.')
  })

  it('omite e-mail quando a API não disponibiliza o campo', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValueOnce(
      loadedPartnerUser('role-operator', { email: undefined }),
    )
    vi.mocked(updateUser).mockResolvedValueOnce(loadedPartnerUser())
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
        capabilities: withCapabilities(),
      }),
    })
    expect(await screen.findByLabelText('E-mail de contato')).toBeDisabled()
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Nome atualizado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).not.toHaveProperty('email')
  })

  it('mostra conflito de edição sem atribuir a falha ao login imutável', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValueOnce(loadedPartnerUser('role-operator', { email: null }))
    vi.mocked(updateUser).mockRejectedValueOnce(new ApiError({ message: 'Conflict', status: 409 }))
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
        capabilities: withCapabilities(),
      }),
    })
    fireEvent.change(await screen.findByLabelText('E-mail de contato'), {
      target: { value: 'contato@gav.com.br' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao atualizar',
        'Este login (e-mail) já está em uso por outro usuário.',
      ),
    )
  })

  it('salva mudança de perfil sem aplicar concessões implicitamente', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))
    vi.mocked(updateUser).mockResolvedValueOnce(loadedPartnerUser('role-admin'))

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    await screen.findByText('Operador de Balcão')
    fireEvent.click(screen.getByText('Administrador Parceiro'))
    expect(
      screen.getByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
    ).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(grantUserProfile).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Usuário atualizado',
        expect.stringMatching(/concessões do perfil/i),
      ),
    )
    expect(screen.getByPlaceholderText('Digite o nome')).toBeInTheDocument()
    expect(screen.queryByText('Não foi possível carregar o usuário.')).not.toBeInTheDocument()
    expect(getUser).toHaveBeenCalledTimes(1)
    const applyButton = screen.getByRole('button', { name: 'Aplicar concessões do perfil salvo' })
    expect(applyButton).toBeEnabled()
    vi.mocked(grantUserProfile).mockResolvedValueOnce([])
    fireEvent.click(applyButton)
    await waitFor(() => expect(grantUserProfile).toHaveBeenCalledWith('user-1', 'role-admin'))
  })

  it('não salva a edição com o parceiro apagado, para não promover a conta à central', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Limpar seleção' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro de validação',
        'Selecione o parceiro do usuário.',
      ),
    )
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('aplica concessões do perfil salvo por ação explícita', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))
    vi.mocked(grantUserProfile).mockResolvedValueOnce([
      {
        id: 'grant-1',
        permission: 'canValidateVouchers',
        expiresAt: null,
        grantedVia: 'PARTNER_ADMIN',
        grantedBy: 'actor-1',
      },
    ])

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    const applyButton = await screen.findByRole('button', {
      name: 'Aplicar concessões do perfil salvo',
    })
    fireEvent.click(applyButton)

    await waitFor(() => expect(grantUserProfile).toHaveBeenCalledWith('user-1', 'role-admin'))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Concessões aplicadas',
        expect.stringMatching(/perfil salvo/i),
      ),
    )
  })

  it('mostra erro próprio quando a aplicação de concessões falha', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))
    vi.mocked(grantUserProfile).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 403', status: 403 }),
    )

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    fireEvent.click(
      await screen.findByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
    )

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao aplicar concessões',
        expect.stringMatching(/permissão/i),
      ),
    )
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('não aplica concessões quando o perfil fica inalterado', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))
    vi.mocked(updateUser).mockResolvedValueOnce(loadedPartnerUser('role-operator'))

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    await screen.findByText('Operador de Balcão')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(updateUser).not.toHaveBeenCalled()
    expect(notify.info).toHaveBeenCalledWith('Nada a salvar', expect.any(String))
    expect(grantUserProfile).not.toHaveBeenCalled()
    expect(notify.warning).not.toHaveBeenCalled()
  })

  it('bloqueia o seletor e a aplicação de concessões na própria conta', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        id: 'user-1',
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    await screen.findByText('Operador de Balcão')
    const adminRole = screen.getByRole('radio', { name: /Administrador Parceiro/ })
    expect(adminRole).toBeDisabled()
    fireEvent.click(adminRole)
    expect(screen.getByRole('radio', { name: /Operador de Balcão/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(
      screen.queryByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/O próprio perfil e suas concessões/)).toBeInTheDocument()
    expect(updateUser).not.toHaveBeenCalled()
    expect(grantUserProfile).not.toHaveBeenCalled()
  })
  it.each([
    [409, 'PERMISSION_PREREQUISITE_MISSING', /Faltam permissões necessárias/],
    [409, undefined, /conflito de permissões/],
    [400, undefined, /não possui permissões válidas/],
  ])('mostra erro de concessões para status %s e código %s', async (status, code, message) => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))
    vi.mocked(grantUserProfile).mockRejectedValueOnce(
      new ApiError({ message: 'Erro', status, code }),
    )
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
    )
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao aplicar concessões',
        expect.stringMatching(message),
      ),
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
      ).toBeEnabled(),
    )
  })

  it('bloqueia salvar e trocar perfil enquanto aplica concessões', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))
    let finish!: () => void
    vi.mocked(grantUserProfile).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve([])
        }),
    )
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled())
    const operatorRole = screen.getByRole('radio', { name: /Operador de Balcão/ })
    expect(operatorRole).toBeDisabled()
    fireEvent.click(operatorRole)
    fireEvent.submit(screen.getByRole('button', { name: 'Salvar' }).closest('form')!)
    expect(updateUser).not.toHaveBeenCalled()
    expect(screen.getByRole('radio', { name: /Administrador Parceiro/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    finish()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled())
  })

  it('desabilita concessões quando o perfil salvo tem permissões vazias', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))
    vi.mocked(listRoles).mockResolvedValueOnce([
      { id: 'role-admin', name: 'PARTNER_ADMIN', label: 'Administrador Parceiro', permissions: [] },
    ])
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })
    await screen.findByText('Este perfil não possui concessões a aplicar.')
    const button = screen.getByRole('button', { name: 'Aplicar concessões do perfil salvo' })
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(grantUserProfile).not.toHaveBeenCalled()
  })

  it('mantém o fluxo de concessões ao atribuir o primeiro perfil', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue({
      ...loadedPartnerUser(),
      roleId: '',
      role: undefined as never,
    })
    vi.mocked(updateUser).mockResolvedValueOnce(loadedPartnerUser('role-admin'))
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ establishmentId: 'est-1', capabilities: withCapabilities() }),
    })
    await screen.findByText('Administrador Parceiro')
    fireEvent.click(screen.getByRole('radio', { name: /Administrador Parceiro/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Usuário atualizado',
        expect.stringMatching(/ação separada/),
      ),
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
      ).toBeEnabled(),
    )
    expect(grantUserProfile).not.toHaveBeenCalled()
  })

  it('usa role.id quando roleId está vazio', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue({ ...loadedPartnerUser('role-admin'), roleId: '' })
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })
    await screen.findByText('Administrador Parceiro')
    expect(screen.getByRole('radio', { name: /Administrador Parceiro/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
      ).toBeEnabled(),
    )
  })
})
