import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { notify } from '../components/@core/CustomToast'
import { ApiError } from '../lib/api/api-error'
import { API_CODE_MESSAGES } from '../lib/errors/sharedMessages'
import { clearTokens, saveTokens } from '../features/auth/storage/token-store'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { listProfiles } from '../features/profiles/api/profiles-api'
import { createUser, getUser, updateUser } from '../features/users/api/users-api'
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

vi.mock('../features/profiles/api/profiles-api', () => ({
  listProfiles: vi.fn(() =>
    Promise.resolve([
      {
        id: 'role-operator',
        name: 'PARTNER_OPERATOR',
        label: 'Operador de Balcão',
        description: '',
        kind: 'partner',
        immutable: true,
        permissions: ['canValidateVouchers'],
      },
      {
        id: 'role-admin',
        name: 'PARTNER_ADMIN',
        label: 'Administrador Parceiro',
        description: '',
        kind: 'partner',
        immutable: true,
        permissions: ['canValidateVouchers', 'canManageUsers'],
      },
      {
        id: 'role-central',
        name: 'GAV_CENTRAL',
        label: 'GAV Central',
        description: '',
        kind: 'gav',
        immutable: false,
        permissions: ['canViewAudit'],
      },
    ]),
  ),
}))

vi.mock('../features/users/api/users-api', () => ({
  createUser: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
  generateCandidatePassword: vi.fn(),
  requirePasswordChange: vi.fn(),
  issueTemporaryPassword: vi.fn(),
}))

// A aba "Concessões" (Tarefa 7) usa o `UserGrantsPanel` de verdade, que busca
// a lista de concessões e o catálogo de permissões por conta própria —
// `listUserGrants`/`listPermissions` resolvem vazio por padrão para que os
// testes que só abrem a aba não precisem configurar isso em cada um.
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

// A aba "Permissões" (Tarefa 6) é onde mora o seletor de perfil
// (`ProfilePicker`, PP-367) e o seu Salvar próprio.
async function irParaAbaPermissoes() {
  fireEvent.click(await screen.findByRole('link', { name: 'Permissões' }))
}

// A aba "Concessões" (Tarefa 7): o `UserGrantsPanel` com a lista das
// concessões em vigor e a revogação.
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
    additionalPermissions: [],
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

  // PP-367 (main, sync T27): perfil restrito é só da Pagana. Na criação, a
  // pré-seleção pega o primeiro perfil que o operador pode atribuir — antes
  // era sempre o primeiro da lista, mesmo restrito.
  it('PP-367: na criação, quem não é Pagana começa no primeiro perfil atribuível, não no restrito', async () => {
    vi.mocked(listProfiles).mockResolvedValueOnce([
      {
        id: 'role-restrito',
        name: 'PARTNER_SUPER',
        label: 'Super Parceiro',
        description: '',
        kind: 'partner',
        immutable: true,
        restricted: true,
        permissions: ['canValidateVouchers'],
      },
      {
        id: 'role-operator',
        name: 'PARTNER_OPERATOR',
        label: 'Operador de Balcão',
        description: '',
        kind: 'partner',
        immutable: true,
        permissions: ['canValidateVouchers'],
      },
    ])
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        pagana: false,
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
      }),
    })
    await irParaAbaPermissoes()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('role-operator'))
    expect(screen.getByRole('option', { name: /Super Parceiro/ })).toBeDisabled()
  })

  it('PP-367: na criação, a Pagana pode começar no perfil restrito', async () => {
    vi.mocked(listProfiles).mockResolvedValueOnce([
      {
        id: 'role-restrito',
        name: 'PARTNER_SUPER',
        label: 'Super Parceiro',
        description: '',
        kind: 'partner',
        immutable: true,
        restricted: true,
        permissions: ['canValidateVouchers'],
      },
    ])
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers', 'canManageMasterData'] }),
    })
    await irParaAbaPermissoes()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('role-restrito'))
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

  // Sync T27: os casos de perfil do PP-367/PP-358/PP-504 (main) portados para
  // a tela em abas do PP-287 (release). O seletor de perfil (`ProfilePicker`)
  // e o seu Salvar moram na aba "Permissões"; desde o PP-367 o perfil governa
  // o usuário, então não há mais "Aplicar concessões do perfil salvo".
  it('trocar Operador por Administrador do Parceiro mostra o diff e o PATCH leva roleId', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))
    vi.mocked(updateUser).mockResolvedValueOnce(loadedPartnerUser('role-admin'))

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    await irParaAbaPermissoes()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('role-operator'))
    // A página lê os perfis de /profiles (não mais de /roles).
    expect(listProfiles).toHaveBeenCalled()
    expect(screen.queryByText(/sessões deste usuário/)).not.toBeInTheDocument()
    fireEvent.change(select, { target: { value: 'role-admin' } })
    expect(screen.getByTestId('profile-diff-added')).toHaveTextContent('Gerenciar usuários')
    expect(
      screen.getByText('As sessões deste usuário serão encerradas ao salvar.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    // O Salvar da aba Permissões manda só `roleId`, nunca os campos da aba Dados.
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(updateUser).toHaveBeenCalledWith('user-1', { roleId: 'role-admin' })
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Usuário atualizado', expect.any(String)),
    )
    // PP-367: sem o aviso de "ação separada" — a página volta para a lista.
    expect(notify.warning).not.toHaveBeenCalled()
    await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalledWith('/usuarios'))
  })

  it('não existe "Aplicar permissões do perfil" nem o aviso de ação separada', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers', 'canManageMasterData'] }),
    })
    await irParaAbaPermissoes()
    await screen.findByRole('option', { name: 'Administrador Parceiro' })
    expect(screen.queryByText('Aplicar permissões do perfil')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Aplicar concessões/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Salve o perfil antes de aplicar/)).not.toBeInTheDocument()
  })

  it.each([
    [409, 'PROFILE_ARCHIVED', 'Este perfil foi arquivado e não pode ser atribuído.'],
    [400, 'PROFILE_KIND_MISMATCH', 'Este perfil não é compatível com o tipo desta conta.'],
    [403, 'SUPERADMIN_REQUIRED', 'Esta ação exige um superadmin Pagana.'],
    [403, 'GAV_ONLY_FLAG_ON_PARTNER', API_CODE_MESSAGES.GAV_ONLY_FLAG_ON_PARTNER],
  ])('%i %s na troca de perfil mostra a mensagem do dicionário', async (status, code, message) => {
    // Com a sessão de pé, um 403 é recusa de domínio — sem tokens guardados o
    // tratamento comum o leria como fim de sessão e ficaria em silêncio.
    saveTokens({ accessToken: 'access', refreshToken: 'refresh' })
    onTestFinished(() => clearTokens())
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))
    vi.mocked(updateUser).mockRejectedValueOnce(new ApiError({ message: 'Erro', status, code }))
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })
    await irParaAbaPermissoes()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('role-operator'))
    fireEvent.change(select, { target: { value: 'role-admin' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Erro ao atualizar', message))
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

    await irParaAbaPermissoes()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('role-operator'))
    fireEvent.change(select, { target: { value: 'role-admin' } })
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

  it('perfil inalterado: não há o que salvar', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))
    vi.mocked(updateUser).mockResolvedValueOnce(loadedPartnerUser('role-operator'))

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    await irParaAbaPermissoes()
    await screen.findByRole('option', { name: 'Operador de Balcão' })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(updateUser).not.toHaveBeenCalled()
    expect(notify.info).toHaveBeenCalledWith('Nada a salvar', expect.any(String))
    expect(notify.warning).not.toHaveBeenCalled()
  })

  it('bloqueia o seletor de perfil na própria conta', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        id: 'user-1',
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    await irParaAbaPermissoes()
    await screen.findByRole('option', { name: 'Operador de Balcão' })
    const select = screen.getByRole('combobox', { name: 'Perfil' })
    expect(select).toBeDisabled()
    expect(select).toHaveValue('role-operator')
    expect(screen.getByText(/O próprio perfil e suas concessões/)).toBeInTheDocument()
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('atribui o primeiro perfil a uma conta sem perfil, sem diff nem aviso de sessões', async () => {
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
    await irParaAbaPermissoes()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    fireEvent.change(select, { target: { value: 'role-admin' } })
    expect(screen.queryByText(/sessões deste usuário/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toMatchObject({ roleId: 'role-admin' })
    expect(notify.warning).not.toHaveBeenCalled()
  })

  it('usa role.id quando roleId está vazio', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue({ ...loadedPartnerUser('role-admin'), roleId: '' })
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })
    await irParaAbaPermissoes()
    await screen.findByRole('option', { name: 'Administrador Parceiro' })
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Perfil' })).toHaveValue('role-admin'),
    )
  })

  it('PP-504: perfil atual arquivado aparece no seletor com o nome da conta, só de leitura', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue({
      ...loadedPartnerUser(),
      roleId: 'role-old',
      role: { id: 'role-old', name: 'PARTNER_ANTIGO', label: 'Operador Antigo' },
    })
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })
    await irParaAbaPermissoes()
    await screen.findByRole('option', { name: 'Operador Antigo (arquivado)' })
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Perfil' })).toHaveValue('role-old'),
    )
    expect(screen.getByRole('option', { name: 'Operador Antigo (arquivado)' })).toBeDisabled()
  })

  it('o seletor de perfil fica desabilitado enquanto o PATCH está em voo', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))
    vi.mocked(updateUser).mockReturnValueOnce(new Promise(() => {}))
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })
    await irParaAbaPermissoes()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('role-operator'))
    fireEvent.change(select, { target: { value: 'role-admin' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(select).toBeDisabled())
  })

  // Revisão final (PP-287): "conceder permissão avulsa" é exclusiva do GAV
  // (`UserConcessoesTab` passa `allowIndividualGrant={false}`). Sync T27: o
  // cartão "Aplicar perfil" também saiu (PP-367, a rota responde 410) — a aba
  // Concessões da conta de parceiro fica só com a lista e a revogação.
  it('aba Concessões do parceiro: sem aplicar perfil e sem permissão avulsa, só a lista', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers'], establishmentId: 'est-1' }),
    })

    await irParaAbaConcessoes()
    await screen.findByText('Concessões', { selector: 'h2' })
    expect(screen.queryByRole('button', { name: /Aplicar concessões/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Conceder permissão avulsa')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conceder permissão' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('combobox', { name: /permissão para adicionar/i }),
    ).not.toBeInTheDocument()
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

  // PP-378 (main, sync T27): na tela única da main o botão de conversão
  // ficava depois dos dados e antes do Salvar; na tela em abas ele mora na
  // aba "Dados do usuário", e só na edição.
  it('PP-378: "Converter para usuário GAV" aparece na aba Dados da edição, não nas outras', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers', 'canManageMasterData'] }),
    })

    expect(
      await screen.findByRole('button', { name: 'Converter para usuário GAV' }),
    ).toBeInTheDocument()
    await irParaAbaPermissoes()
    await screen.findByRole('combobox', { name: 'Perfil' })
    expect(
      screen.queryByRole('button', { name: 'Converter para usuário GAV' }),
    ).not.toBeInTheDocument()
  })

  it('PP-378: na criação não há botão de conversão', async () => {
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers', 'canManageMasterData'] }),
    })
    await screen.findByPlaceholderText('Digite o nome')
    expect(screen.queryByRole('button', { name: /Converter para usuário/ })).not.toBeInTheDocument()
  })

  // Revisão do sync T27: o espelho do "Alteração de perfil não salva" da aba
  // Dados. Salvar o perfil não pode descartar em silêncio um dado editado e
  // não salvo na aba Dados — antes do PP-367 o Salvar do perfil nunca saía da
  // página; agora sai, e por isso precisa desta trava.
  it('editar Dados sem salvar e depois salvar o perfil não descarta os dados: fica na página e avisa', async () => {
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))
    vi.mocked(updateUser).mockResolvedValueOnce(loadedPartnerUser('role-admin'))
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })

    fireEvent.change(await screen.findByDisplayValue('Ana Operadora'), {
      target: { value: 'Nome não salvo' },
    })
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await irParaAbaPermissoes()
    confirmSpy.mockRestore()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('role-operator'))
    fireEvent.change(select, { target: { value: 'role-admin' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(updateUser).toHaveBeenCalledWith('user-1', { roleId: 'role-admin' })
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Alteração nos dados não salva',
        expect.stringMatching(/aba Dados do usuário/i),
      ),
    )
    expect(routerMocks.navigate).not.toHaveBeenCalled()
  })

  // PP-504 (main): o gatilho real é a TROCA de perfil, pela aba Permissões.
  it('PP-504: trocar o perfil recusado por PERMISSION_REQUIRED_BY_GRANTED lista as adicionais afetadas', async () => {
    saveTokens({ accessToken: 'access', refreshToken: 'refresh' })
    onTestFinished(() => clearTokens())
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-admin'))
    vi.mocked(updateUser).mockRejectedValueOnce(
      new ApiError({
        message: 'x',
        status: 409,
        code: 'PERMISSION_REQUIRED_BY_GRANTED',
        responseBody: { code: 'PERMISSION_REQUIRED_BY_GRANTED', permissions: ['canIssueVouchers'] },
      }),
    )
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageMasterData'],
        capabilities: withCapabilities(),
      }),
    })
    await irParaAbaPermissoes()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('role-admin'))
    fireEvent.change(select, { target: { value: 'role-operator' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao atualizar',
        expect.stringContaining('Emitir vouchers'),
      ),
    )
    expect(updateUser).toHaveBeenCalledWith('user-1', { roleId: 'role-operator' })
  })

  // Por último: troca o mock de `listProfiles` para o resto do arquivo.
  it('sem `permissions` nos perfis: sem lista nem diff, e o aviso de sessões continua', async () => {
    vi.mocked(listProfiles).mockResolvedValue(
      (await vi.mocked(listProfiles)()).map(({ permissions: _omit, ...rest }) => rest),
    )
    routerMocks.useParams.mockReturnValue({ userId: 'user-1' })
    vi.mocked(getUser).mockResolvedValue(loadedPartnerUser('role-operator'))
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({ permissions: ['canManageUsers', 'canManageMasterData'] }),
    })
    await irParaAbaPermissoes()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('role-operator'))
    fireEvent.change(select, { target: { value: 'role-admin' } })
    expect(screen.queryByTestId('profile-diff-added')).not.toBeInTheDocument()
    expect(screen.getByText(/não estão visíveis para o seu usuário/)).toBeInTheDocument()
    expect(
      screen.getByText('As sessões deste usuário serão encerradas ao salvar.'),
    ).toBeInTheDocument()
  })
})
