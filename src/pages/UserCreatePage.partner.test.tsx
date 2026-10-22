import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { notify } from '../components/@core/CustomToast'
import { ApiError } from '../lib/api/api-error'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { createUser, getUser, grantUserProfile, updateUser } from '../features/users/api/users-api'
import { listUserGrants } from '../features/users/api/user-access-api'
import type { PermissionGrant } from '../features/users/types/user.types'
import { UserPage as UserCreatePage } from './user/UserPage'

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

// A aba "Concessões" (Tarefa 7) usa o `UserGrantsPanel` de verdade, que busca
// a lista de concessões e o catálogo de permissões por conta própria —
// `listUserGrants`/`listPermissions` resolvem vazio por padrão para que os
// testes que só clicam em "Aplicar concessões do perfil salvo" não precisem
// configurar isso em cada um.
vi.mock('../features/users/api/user-access-api', () => ({
  listUserGrants: vi.fn(() => Promise.resolve([])),
  grantUserPermissions: vi.fn(),
  revokeUserPermission: vi.fn(),
}))

vi.mock('../features/auth/api/permissions-api', () => ({
  listPermissions: vi.fn(() => Promise.resolve([])),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(() => Promise.resolve({ id: 'est-1', name: 'Parceiro Um' })),
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

// A aba "Senha" (Tarefa 5) vive numa rota própria: o campo de senha não está
// mais na mesma tela do nome/e-mail (aba "Dados do usuário"), então todo
// fluxo de criação precisa navegar até ela para preencher a senha e voltar
// para "Dados do usuário" antes de clicar Salvar (o botão só existe lá).
function irParaAbaSenha() {
  fireEvent.click(screen.getByRole('link', { name: 'Senha' }))
}

function irParaAbaDados() {
  fireEvent.click(screen.getByRole('link', { name: 'Dados do usuário' }))
}

// A aba "Concessões" (Tarefa 7) é onde "Aplicar concessões do perfil salvo"
// mora agora — a Tarefa 4 a tirou da tela única, e a Tarefa 7 a devolve
// dentro do `UserGrantsPanel`, numa aba própria.
async function irParaAbaConcessoes() {
  fireEvent.click(await screen.findByRole('link', { name: 'Concessões' }))
}

// A aba "Histórico de concessões" (Tarefa 8) é a irmã da "Concessões": o
// MESMO `UserGrantsPanel`, com `variant: 'history'` — lista completa, sem
// o filtro "só ativas" da aba Concessões.
async function irParaAbaHistorico() {
  fireEvent.click(await screen.findByRole('link', { name: 'Histórico de concessões' }))
}

async function preencherECriar() {
  await screen.findByPlaceholderText('Digite o nome')
  fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
    target: { value: 'Ana Operadora' },
  })
  fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
    target: { value: 'ana@gav.com.br' },
  })
  irParaAbaSenha()
  fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
    target: { value: 'senha-forte-123' },
  })
  irParaAbaDados()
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

  it('409 sem código diz que o e-mail já está em uso', async () => {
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

    await screen.findByPlaceholderText('Digite o nome')
    expect(screen.queryByText('GAV Central')).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('+55 11 99999-9999'), {
      target: { value: '+55 11 99999-9999' },
    })
    const appAccessSwitch = screen.getByRole('switch', { name: 'Alternar acesso ao aplicativo' })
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

    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
      target: { value: 'ana@gav.com.br' },
    })
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'senha-forte-123' },
    })
    irParaAbaDados()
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

  it('PP-250: e-mail editável e sem o campo de login; salvar só o nome não manda email nem login', async () => {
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
    expect(emailInput).toBeEnabled()
    // O `login` (obsoleto) não aparece mais: a identidade é o e-mail.
    expect(screen.queryByLabelText('Login')).toBeNull()
    expect(screen.queryByDisplayValue('financeiro2@mundolugano.com.br')).toBeNull()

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

    const emailInput = await screen.findByLabelText('E-mail')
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
    expect(await screen.findByLabelText('E-mail')).toBeEnabled()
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
    const emailInput = await screen.findByLabelText('E-mail')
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
    expect(await screen.findByLabelText('E-mail')).toBeDisabled()
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Nome atualizado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).not.toHaveProperty('email')
  })

  it('409 sem código na edição fala do e-mail em uso, sem atribuir a falha ao login imutável', async () => {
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
    fireEvent.change(await screen.findByLabelText('E-mail'), {
      target: { value: 'contato@gav.com.br' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao atualizar',
        'Este e-mail já está em uso por outro usuário.',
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

    // A aba "Permissões" (Tarefa 6) tem o seu próprio Salvar — o PATCH que
    // ele manda leva só `roleId`, nunca os campos da aba "Dados do usuário".
    fireEvent.click(await screen.findByRole('link', { name: 'Permissões' }))
    await screen.findByText('Operador de Balcão')
    fireEvent.click(screen.getByText('Administrador Parceiro'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(updateUser).toHaveBeenCalledWith('user-1', { roleId: 'role-admin' })
    expect(grantUserProfile).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Usuário atualizado',
        expect.stringMatching(/concessões do perfil/i),
      ),
    )
    expect(getUser).toHaveBeenCalledTimes(1)
  })

  // Revisão final (PP-287): o split em abas introduziu uma regressão — a
  // tela única antiga mandava Dados e Permissões no MESMO PATCH, então um
  // perfil trocado nunca se perdia. Com Salvars separados, trocar o perfil
  // na aba Permissões, ir para Dados (confirmando o aviso da Tarefa 9) e
  // salvar só Dados não pode descartar a troca de perfil em silêncio.
  it('trocar o perfil sem salvar e depois salvar Dados não descarta a troca: fica na página e avisa', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))
    vi.mocked(updateUser).mockResolvedValueOnce(
      loadedPartnerUser('role-operator', { name: 'Nome Atualizado' }),
    )

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    fireEvent.click(await screen.findByRole('link', { name: 'Permissões' }))
    await screen.findByText('Operador de Balcão')
    fireEvent.click(screen.getByText('Administrador Parceiro'))
    // Não clica no Salvar da aba Permissões: a troca fica pendente.

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    irParaAbaDados()
    confirmSpy.mockRestore()

    fireEvent.change(await screen.findByPlaceholderText('Digite o nome'), {
      target: { value: 'Nome Atualizado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(updateUser).toHaveBeenCalledWith('user-1', { name: 'Nome Atualizado' })
    expect(routerMocks.navigate).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Alteração de perfil não salva',
        expect.stringMatching(/aba Permissões/i),
      ),
    )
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

    // "Aplicar concessões do perfil salvo" mora na aba Concessões (Tarefa 7),
    // dentro do `UserGrantsPanel` — a Tarefa 4 a tirou da tela única.
    await irParaAbaConcessoes()
    const applyButton = await screen.findByRole('button', {
      name: 'Aplicar concessões do perfil salvo',
    })
    fireEvent.click(applyButton)

    await waitFor(() =>
      expect(grantUserProfile).toHaveBeenCalledWith('user-1', 'role-admin', undefined),
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Perfil aplicado',
        expect.stringMatching(/perfil/i),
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

    await irParaAbaConcessoes()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
    )

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível aplicar o perfil',
        expect.stringMatching(/permissão/i),
      ),
    )
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('não aplica concessões quando o perfil fica inalterado', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    fireEvent.click(await screen.findByRole('link', { name: 'Permissões' }))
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

    fireEvent.click(await screen.findByRole('link', { name: 'Permissões' }))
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
    // Revisão final (PP-287): o apply-perfil usa o MESMO mapeamento que a
    // antiga `UserCreatePage.tsx` (removida na Tarefa 4) usava para esta
    // ação — restaurado em `UserGrantsPanel.tsx` porque o genérico
    // `USER_WRITE_STATUS_MESSAGES` (pensado para criar/editar usuário)
    // produzia mensagens sem sentido aqui (ex.: 409 de "login duplicado").
    [
      409,
      'PERMISSION_PREREQUISITE_MISSING',
      'Faltam permissões necessárias para aplicar este perfil.',
    ],
    [409, undefined, 'Há um conflito de permissões. Revise as concessões do usuário.'],
    [400, undefined, 'O perfil não possui permissões válidas para aplicar.'],
  ])('mostra erro de concessões para status %s e código %s', async (status, code, message) => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))
    vi.mocked(grantUserProfile).mockRejectedValueOnce(
      new ApiError({ message: 'Erro', status, code }),
    )
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })
    await irParaAbaConcessoes()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
    )
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Não foi possível aplicar o perfil', message),
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
      ).toBeEnabled(),
    )
  })

  // Revisão final (PP-287): a spec original só dava a esta conta "aplicar
  // perfil salvo" + a lista de concessões — "conceder permissão avulsa" é
  // exclusiva do GAV (Plano B, GavUserPage, fora desta tela). A Tarefa 7
  // tinha ido além do escopo; o dono decidiu reverter
  // (`UserConcessoesTab` agora passa `allowIndividualGrant={false}`). Este
  // teste trava o escopo revertido.
  it('não mostra "Conceder permissão avulsa" na aba Concessões do parceiro', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })

    await irParaAbaConcessoes()
    expect(
      await screen.findByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Conceder permissão avulsa')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conceder permissão' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('combobox', { name: /permissão para adicionar/i }),
    ).not.toBeInTheDocument()
  })

  // Antes das Tarefas 4-7, "Aplicar concessões" vivia na MESMA tela do
  // seletor de perfil e do "Salvar": pendente a chamada, os dois ficavam
  // travados (mutex entre as duas ações). Agora "Concessões" é uma aba/rota
  // própria (Tarefa 7) — o seletor de perfil e o "Salvar" moram na aba
  // "Permissões" (Tarefa 6), noutra rota, e não aparecem mais na mesma tela
  // enquanto a concessão está em voo. O que continua valendo, e é o que este
  // teste verifica agora, é o próprio botão não aceitar um segundo clique
  // (sem reenviar `grantUserProfile`) enquanto a chamada anterior não volta.
  it('bloqueia reenvio do botão de aplicar enquanto a concessão do perfil está pendente', async () => {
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
    await irParaAbaConcessoes()
    const applyButton = await screen.findByRole('button', {
      name: 'Aplicar concessões do perfil salvo',
    })
    fireEvent.click(applyButton)
    await waitFor(() => expect(applyButton).toBeDisabled())
    fireEvent.click(applyButton)
    expect(grantUserProfile).toHaveBeenCalledTimes(1)
    finish()
    await waitFor(() => expect(applyButton).toBeEnabled())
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
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        establishmentId: 'est-1',
        capabilities: withCapabilities(),
      }),
    })
    fireEvent.click(await screen.findByRole('link', { name: 'Permissões' }))
    await screen.findByText('Administrador Parceiro')
    fireEvent.click(screen.getByRole('radio', { name: /Administrador Parceiro/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Usuário atualizado',
        expect.stringMatching(/ação separada/),
      ),
    )
    // "Aplicar concessões do perfil salvo" mora na aba Concessões (Tarefa 7).
    await irParaAbaConcessoes()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Aplicar concessões do perfil salvo' }),
      ).toBeEnabled(),
    )
    expect(grantUserProfile).not.toHaveBeenCalled()
  })

  it('aba Histórico lista concessões expiradas que a aba Concessões esconde', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))
    // `mockResolvedValue` (não `Once`): a aba Concessões e a aba Histórico
    // compartilham a MESMA `queryKey` (`queryKeys.users.grants`), então
    // trocar de aba remonta o `UserGrantsPanel` e refaz o fetch
    // (`staleTime: 0` no QueryClient de teste) — precisa resolver de novo.
    const expiredGrants: PermissionGrant[] = [
      {
        permission: 'canValidateVouchers',
        expiresAt: new Date(Date.now() - 86_400_000).toISOString(),
        grantedVia: null,
        grantedBy: null,
      },
    ]
    vi.mocked(listUserGrants).mockResolvedValue({
      items: expiredGrants,
      total: expiredGrants.length,
      limit: 50,
      offset: 0,
    })

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })

    // Na aba Concessões (variant: 'manage'), o filtro "só ativas" esconde essa
    // concessão expirada.
    await irParaAbaConcessoes()
    await screen.findByText('Concessões', { selector: 'h2' })
    expect(screen.queryByText(/expirou em/i)).not.toBeInTheDocument()

    // Na aba Histórico (variant: 'history'), a MESMA concessão aparece — a
    // lista não é filtrada.
    await irParaAbaHistorico()
    expect(await screen.findByText(/expirou em/i)).toBeInTheDocument()
  })

  it('usa role.id quando roleId está vazio', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue({ ...loadedPartnerUser('role-admin'), roleId: '' })
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })
    fireEvent.click(await screen.findByRole('link', { name: 'Permissões' }))
    await screen.findByText('Administrador Parceiro')
    expect(screen.getByRole('radio', { name: /Administrador Parceiro/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
  })
})
