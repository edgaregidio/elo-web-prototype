import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import {
  createTestQueryClient,
  paganaUser,
  renderWithProviders,
  withCapabilities,
} from '../test/renderWithProviders'
import { queryKeys } from '../lib/query/query-keys'
import { notify } from '../components/@core/CustomToast'
import { ApiError } from '../lib/api/api-error'
import { API_CODE_MESSAGES } from '../lib/errors/sharedMessages'
import { clearTokens, saveTokens } from '../features/auth/storage/token-store'
import { SessionEndedError } from '../features/auth/password-rules'
import type { PermissionGrant, User } from '../features/users/types/user.types'
import type { PageResult } from '../types/pagination.types'
import GavUserPage from './GavUserPage'
import { listProfiles } from '../features/profiles/api/profiles-api'
import { SESSIONS_ENDED_NOTICE } from '../features/profiles/components/ProfilePicker'
import { createUser, getUser, updateUser } from '../features/users/api/users-api'
import {
  grantUserPermissions,
  listUserGrants,
  listUserCities,
  listUserMemberships,
  listAllCompanies,
  listBusinessUnits,
  setUserMembership,
  removeUserMembership,
  revokeUserPermission,
  setUserCities,
} from '../features/users/api/user-access-api'

const routerMocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  useParams: vi.fn<() => { userId?: string }>(() => ({ userId: 'gav-user-1' })),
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
      {
        id: 'role-fin',
        name: 'GAV_FINANCEIRO',
        label: 'Financeiro GAV',
        description: 'Financeiro',
        kind: 'gav',
        immutable: false,
        permissions: ['canViewAudit'],
      },
      {
        id: 'role-empresas',
        name: 'GAV_EMPRESAS',
        label: 'Empresas GAV',
        description: 'Empresas',
        kind: 'gav',
        immutable: false,
        permissions: ['canManageCompanyMembers'],
        restricted: true,
      },
      {
        id: 'role-partner',
        name: 'PARTNER_OPERATOR',
        label: 'Operador do Parceiro',
        description: 'Parceiro',
        kind: 'partner',
        immutable: true,
        permissions: ['canValidateVouchers'],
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
  listBusinessUnits: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  listAllCompanies: vi.fn(() => Promise.resolve([])),
  listUserCities: vi.fn(() => Promise.resolve([])),
  listUserGrants: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 })),
  listUserMemberships: vi.fn(() => Promise.resolve([])),
  removeUserMembership: vi.fn(() => Promise.resolve()),
  revokeUserPermission: vi.fn(() => Promise.resolve()),
  setUserCities: vi.fn(),
  setUserMembership: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

function grantsPage(items: PermissionGrant[]): PageResult<PermissionGrant> {
  return { items, total: items.length, limit: 20, offset: 0 }
}

/** O seletor de adicionais (o pedido temporário também tem caixas de seleção). */
async function openAddAdditionalForm() {
  const toggle = await screen.findByRole('button', { name: /Adicionar permissão/i })
  if (toggle.getAttribute('aria-expanded') === 'false') {
    fireEvent.click(toggle)
  }
}

async function additionalBox(name: RegExp) {
  await openAddAdditionalForm()
  const group = await screen.findByRole('group', { name: 'Permissões a adicionar' })
  return within(group).findByRole('checkbox', { name })
}

/** A API de verdade: filtra por `status` e pagina por `limit`/`offset`. */
function grantsServer(all: PermissionGrant[]) {
  return async (_id: string, params: { status?: string; limit?: number; offset?: number } = {}) => {
    const matching = all.filter((item) => !params.status || item.status === params.status)
    const offset = params.offset ?? 0
    const limit = params.limit ?? 50
    return { items: matching.slice(offset, offset + limit), total: matching.length, limit, offset }
  }
}

function loadedUser(overrides: Partial<User> = {}): User {
  return {
    id: 'gav-user-1',
    login: 'gav@example.com',
    name: 'GAV Original',
    email: 'gav@example.com',
    phone: null,
    roleId: 'role-gav',
    role: { id: 'role-gav', name: 'GAV_CENTRAL', label: 'Central GAV' },
    permissions: [],
    additionalPermissions: [],
    establishmentId: null,
    establishment: null,
    active: true,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  routerMocks.useParams.mockReturnValue({ userId: 'gav-user-1' })
  vi.mocked(getUser).mockReset().mockResolvedValue(loadedUser())
  vi.mocked(updateUser).mockReset().mockResolvedValue(loadedUser())
  vi.mocked(createUser).mockReset().mockResolvedValue(loadedUser())
  vi.mocked(listUserCities).mockReset().mockResolvedValue([])
  vi.mocked(listUserMemberships).mockReset().mockResolvedValue([])
  vi.mocked(listUserGrants).mockReset().mockResolvedValue(grantsPage([]))
  vi.mocked(listAllCompanies).mockReset().mockResolvedValue([])
  vi.mocked(listBusinessUnits)
    .mockReset()
    .mockResolvedValue({ items: [], total: 0, limit: 0, offset: 0 })
  vi.mocked(setUserCities).mockReset().mockResolvedValue(undefined)
  vi.mocked(setUserMembership).mockReset().mockResolvedValue(undefined)
})

describe('GavUserPage — editar', () => {
  afterEach(() => {
    vi.clearAllMocks()
    routerMocks.useParams.mockReturnValue({ userId: 'gav-user-1' })
  })

  it('PP-250: e-mail editável, sem o campo de login; salvar só o nome não manda email nem login', async () => {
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
      additionalPermissions: [],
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
      additionalPermissions: [],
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

    expect(await screen.findByDisplayValue('supervisor@gav.com.br')).toBeEnabled()
    // O `login` (obsoleto) não aparece mais: a identidade é o e-mail.
    expect(screen.queryByText(/Login \(imutável\)/)).toBeNull()
    expect(screen.queryByText('financeiro2@gav.com.br')).toBeNull()

    fireEvent.change(screen.getByLabelText('Nome'), {
      target: { value: 'Financeiro GAV Atualizado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    const payload = vi.mocked(updateUser).mock.calls[0][1]
    expect(payload).not.toHaveProperty('email')
    expect(payload).not.toHaveProperty('login')
    // Só o campo alterado: `roleId` e `active` intactos não vão no PATCH,
    // para não reverter o que outro administrador mudou nesse meio tempo.
    expect(payload).toEqual({ name: 'Financeiro GAV Atualizado' })
  })

  it('adiciona permissão avulsa e remove concessão usando as rotas de grants', async () => {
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
      additionalPermissions: [],
      establishmentId: null,
      establishment: null,
      active: true,
      createdAt: '2026-09-30T00:00:00.000Z',
      updatedAt: '2026-09-30T00:00:00.000Z',
    })
    vi.mocked(listUserGrants).mockImplementation(
      grantsServer([
        {
          permission: 'canViewAudit',
          channel: 'both',
          expiresAt: null,
          grantedVia: 'manual',
          grantedBy: 'pagana',
          status: 'ACTIVE',
          origin: { kind: 'manual' },
        },
      ]),
    )

    renderWithProviders(<GavUserPage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        capabilities: withCapabilities(),
      }),
    })

    fireEvent.click(await additionalBox(/Emitir vouchers/))
    const addButton = screen.getByRole('button', { name: 'Adicionar permissões' })
    await waitFor(() => expect(addButton).not.toBeDisabled())
    fireEvent.click(addButton)
    await waitFor(() =>
      expect(grantUserPermissions).toHaveBeenCalledWith('gav-user-1', {
        permissions: ['canIssueVouchers'],
      }),
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Revogar Ver trilha de auditoria' }))
    const dialog = await screen.findByRole('dialog', { name: 'Revogar permissão adicional' })
    expect(revokeUserPermission).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revogar' }))
    await waitFor(() =>
      expect(revokeUserPermission).toHaveBeenCalledWith('gav-user-1', 'canViewAudit', undefined),
    )
  })

  it('salvamento só de cidades (sem PATCH) com um GET mais novo do detalhe em voo: o dado novo prevalece', async () => {
    const queryClient = createTestQueryClient()
    let releaseNewerGet!: () => void
    const newerGet = new Promise<User>((resolve) => {
      releaseNewerGet = () => resolve(loadedUser({ name: 'Nome novo no servidor' }))
    })
    vi.mocked(getUser).mockReset().mockResolvedValueOnce(loadedUser()).mockReturnValueOnce(newerGet)
    vi.mocked(listUserCities).mockResolvedValue([{ id: 'city-1', name: 'Goiânia', uf: 'GO' }])
    renderWithProviders(<GavUserPage />, {
      queryClient,
      user: paganaUser({
        permissions: ['canManageUsers', 'canManageCompanyMembers'],
        capabilities: withCapabilities(),
      }),
    })
    await screen.findByDisplayValue('GAV Original')
    const cityIdsField = await screen.findByLabelText(
      'IDs de cidades explícitas (fallback técnico)',
    )
    await waitFor(() => expect(cityIdsField).toHaveValue('city-1'))
    fireEvent.change(cityIdsField, { target: { value: '' } })
    fireEvent.blur(cityIdsField)
    void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('gav-user-1') })
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))

    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalledTimes(1))
    expect(setUserCities).toHaveBeenCalledWith('gav-user-1', [])
    expect(updateUser).not.toHaveBeenCalled()

    releaseNewerGet()
    await waitFor(() => expect(screen.getByLabelText('Nome')).toHaveValue('Nome novo no servidor'))
    expect(queryClient.getQueryData<User>(queryKeys.users.detail('gav-user-1'))?.name).toBe(
      'Nome novo no servidor',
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
      additionalPermissions: [],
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
      additionalPermissions: [],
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
    const cityIdsField = screen.getByLabelText('IDs de cidades explícitas (fallback técnico)')
    fireEvent.change(cityIdsField, { target: { value: '' } })
    fireEvent.blur(cityIdsField)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))

    await waitFor(() =>
      expect(removeUserMembership).toHaveBeenCalledWith('gav-user-1', 'company-1'),
    )
    await waitFor(() => expect(setUserCities).toHaveBeenCalledWith('gav-user-1', []))
  })
})

describe('GavUserPage — regressões da stack', () => {
  function renderEditor(structure = false) {
    return renderWithProviders(<GavUserPage />, {
      user: paganaUser({
        permissions: structure
          ? ['canManageUsers', 'canManageCompanyMembers', 'canViewCompanyStructure']
          : ['canManageUsers'],
      }),
    })
  }
  async function save() {
    await screen.findByDisplayValue('GAV Original')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    // Sem alteração nos dados da conta não há PATCH (ver os testes de payload):
    // o fim do salvamento é a navegação.
    await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalled())
  }
  it('salvar uma conta existente preserva a query da rota (página e filtros do histórico, PP-297)', async () => {
    renderWithProviders(<GavUserPage />, {
      user: paganaUser({ permissions: ['canManageUsers'] }),
      initialEntries: ['/usuarios/gav-user-1?status=REVOKED&limit=50'],
    })
    await screen.findByDisplayValue('GAV Original')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() =>
      expect(routerMocks.navigate).toHaveBeenCalledWith(
        '/usuarios/gav-user-1?status=REVOKED&limit=50',
      ),
    )
  })
  it('preserva cidades quando a consulta ainda está pendente', async () => {
    vi.mocked(listUserCities).mockImplementation(() => new Promise(() => {}))
    renderEditor(true)
    await save()
    expect(setUserCities).not.toHaveBeenCalled()
  })
  it('preserva cidades e vínculos quando as consultas falham', async () => {
    vi.mocked(listUserCities).mockRejectedValue(new Error('offline'))
    vi.mocked(listUserMemberships).mockRejectedValue(new Error('offline'))
    renderEditor(true)
    await save()
    expect(setUserCities).not.toHaveBeenCalled()
    expect(setUserMembership).not.toHaveBeenCalled()
    expect(removeUserMembership).not.toHaveBeenCalled()
  })
  it('preserva edições não salvas após conceder permissão', async () => {
    vi.mocked(getUser).mockImplementation(async () =>
      loadedUser({
        permissions: vi.mocked(getUser).mock.calls.length > 1 ? ['canManageUsers'] : [],
      }),
    )
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nome não salvo' } })
    fireEvent.click(await additionalBox(/Emitir vouchers/))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('Nome')).toHaveValue('Nome não salvo')
  })
  it.each([null, '', '   '])(
    'salva usuário legado com e-mail vazio (%j) sem reenviar o e-mail intacto',
    async (email) => {
      vi.mocked(getUser).mockResolvedValue(loadedUser({ email }))
      renderEditor()
      await save()
      // Campo editável mas não tocado: reenviar `null` apagaria o e-mail que
      // outro administrador tenha preenchido nesse meio tempo.
      expect(updateUser).not.toHaveBeenCalled()
    },
  )
  it('envia o e-mail do usuário legado quando ele é preenchido', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ email: null }))
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('E-mail'), {
      target: { value: 'novo@gav.com.br' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ email: 'novo@gav.com.br' })
  })
  it('depois de salvar, tela e base seguem a resposta: o próximo PATCH não reverte outro admin', async () => {
    // Outro administrador desativou a conta; a resposta do PATCH traz isso.
    vi.mocked(updateUser).mockImplementation(async (_id, input) =>
      loadedUser({ name: input.name ?? 'GAV Original', active: false }),
    )
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Primeiro nome' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalled())

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Segundo nome' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
    expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ name: 'Segundo nome' })
  })
  it('omite email quando a API não disponibiliza a propriedade', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ email: undefined }))
    renderEditor()
    await save()
    expect(screen.getByLabelText('E-mail')).toBeDisabled()
    expect(updateUser).not.toHaveBeenCalled()
  })
  it('bloqueia e-mail inválido do usuário legado', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ email: null }))
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    expect(updateUser).not.toHaveBeenCalled()
  })
  it('não regrava vínculo inativo nem cidades ao salvar dados pessoais', async () => {
    vi.mocked(listUserMemberships).mockResolvedValue([
      {
        companyId: 'company-1',
        companyName: 'Empresa Um',
        active: false,
        allUnits: false,
        unitIds: ['unit-1'],
      },
    ])
    vi.mocked(listUserCities).mockResolvedValue([{ id: 'city-1', name: 'Goiânia', uf: 'GO' }])
    renderEditor(true)
    await screen.findByText('Empresa Um')
    await screen.findByText('Goiânia - GO')
    await save()
    expect(setUserMembership).not.toHaveBeenCalled()
    expect(setUserCities).not.toHaveBeenCalled()
    expect(removeUserMembership).not.toHaveBeenCalled()
  })
  it('não reenvia o perfil intacto, mesmo quando role vem como nome de perfil', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ role: 'GAV_CENTRAL' }))
    renderEditor()
    await save()
    // O nome foi resolvido para o id do perfil na carga; sem troca, nada vai.
    expect(updateUser).not.toHaveBeenCalled()
  })
  it('envia active só quando o administrador o altera', async () => {
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.click(screen.getByRole('button', { name: 'Alternar situação' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ active: false })
  })
  it('não grava as cidades quando a escrita de um vínculo falha', async () => {
    vi.mocked(listUserMemberships).mockResolvedValue([
      {
        companyId: 'company-1',
        companyName: 'Empresa Um',
        active: true,
        allUnits: true,
        unitIds: [],
      },
    ])
    vi.mocked(listUserCities).mockResolvedValue([{ id: 'city-1', name: 'Goiânia', uf: 'GO' }])
    vi.mocked(removeUserMembership).mockRejectedValue(new Error('SUPERADMIN_REQUIRED'))
    renderEditor(true)
    await screen.findByText('Empresa Um')
    await screen.findByText('Goiânia - GO')
    fireEvent.click(screen.getByRole('button', { name: 'Remover Empresa Um' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remover cidade Goiânia - GO' }))
    await save()
    expect(removeUserMembership).toHaveBeenCalledWith('gav-user-1', 'company-1')
    // Cidades estreitam a conta e dependem dos vínculos: sem eles, não vão.
    expect(setUserCities).not.toHaveBeenCalled()
  })
  describe('salas do vínculo', () => {
    const restricted = {
      companyId: 'company-1',
      companyName: 'Empresa Um',
      active: true,
      allUnits: false,
      unitIds: ['unit-1'],
    }
    async function openUnits() {
      vi.mocked(listUserMemberships).mockResolvedValue([restricted])
      vi.mocked(listBusinessUnits).mockResolvedValue({
        items: [{ id: 'unit-1', name: 'Sala Um', city: null }],
        total: 1,
        limit: 50,
        offset: 0,
      } as never)
      renderEditor(true)
      await screen.findByText('Empresa Um')
      fireEvent.click(screen.getByRole('button', { name: 'Escolher salas específicas' }))
      return screen.findByRole('checkbox', { name: /Sala Um/ })
    }

    // Desmarcar a última sala não pode virar "todas as salas, inclusive
    // futuras": um PUT com a lista vazia libera todas.
    it('desmarcar a última sala deixa o vínculo sem salas e bloqueia o salvamento', async () => {
      const unit = await openUnits()
      fireEvent.click(unit)

      expect(screen.getByText(/Nenhuma sala selecionada\./)).toBeInTheDocument()
      expect(screen.queryByText(/Todas as salas, inclusive futuras\./)).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
      expect(await screen.findByText(/Há um vínculo sem salas/)).toBeInTheDocument()
      expect(setUserMembership).not.toHaveBeenCalled()
      expect(routerMocks.navigate).not.toHaveBeenCalled()
    })

    it('liberar todas as salas é uma ação explícita e grava a lista vazia', async () => {
      const unit = await openUnits()
      fireEvent.click(unit)
      fireEvent.click(screen.getByRole('button', { name: 'Liberar todas as salas' }))

      expect(screen.getByText(/Todas as salas, inclusive futuras\./)).toBeInTheDocument()
      await save()
      expect(setUserMembership).toHaveBeenCalledWith('gav-user-1', 'company-1', [])
    })

    it('escolher outra sala no lugar da última grava só a nova', async () => {
      vi.mocked(listBusinessUnits).mockResolvedValue({
        items: [
          { id: 'unit-1', name: 'Sala Um', city: null },
          { id: 'unit-2', name: 'Sala Dois', city: null },
        ],
        total: 2,
        limit: 50,
        offset: 0,
      } as never)
      vi.mocked(listUserMemberships).mockResolvedValue([restricted])
      renderEditor(true)
      await screen.findByText('Empresa Um')
      fireEvent.click(screen.getByRole('button', { name: 'Escolher salas específicas' }))
      fireEvent.click(await screen.findByRole('checkbox', { name: /Sala Dois/ }))
      fireEvent.click(screen.getByRole('checkbox', { name: /Sala Um/ }))
      await save()
      expect(setUserMembership).toHaveBeenCalledWith('gav-user-1', 'company-1', ['unit-2'])
    })
  })
  describe('edição da própria conta', () => {
    function renderSelf(queryClient = createTestQueryClient()) {
      return renderWithProviders(<GavUserPage />, {
        queryClient,
        user: paganaUser({
          id: 'gav-user-1',
          permissions: ['canManageUsers', 'canManageCompanyMembers', 'canViewCompanyStructure'],
        }),
      })
    }

    it('trava perfil, situação, concessões, vínculos e cidades', async () => {
      renderSelf()
      await screen.findByDisplayValue('GAV Original')

      expect(screen.getByRole('combobox', { name: 'Perfil' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Alternar situação' })).toBeDisabled()
      expect(screen.queryByRole('button', { name: 'Adicionar permissões' })).not.toBeInTheDocument()
      expect(screen.getByText(/próprias concessões não podem ser alteradas/)).toBeInTheDocument()
      expect(
        screen.getByText(/próprios vínculos e cidades não podem ser alterados/),
      ).toBeInTheDocument()
      expect(
        screen.queryByLabelText('IDs de cidades explícitas (fallback técnico)'),
      ).not.toBeInTheDocument()
    })

    const fakeLock = {
      session: { tokens: null, generation: 0, owner: null },
      save() {},
      clear() {},
    }
    function renderSelfWith(writeOwnAccount: ReturnType<typeof vi.fn>) {
      return renderWithProviders(<GavUserPage />, {
        user: paganaUser({
          id: 'gav-user-1',
          permissions: ['canManageUsers', 'canManageCompanyMembers', 'canViewCompanyStructure'],
        }),
        auth: { writeOwnAccount: writeOwnAccount as never },
      })
    }
    async function editOwnName() {
      await screen.findByDisplayValue('GAV Original')
      fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Meu nome novo' } })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    }

    it('o PATCH da própria conta passa pelo provider (PP-203); sessão encerrada: nada de aviso nem navegação', async () => {
      const writeOwnAccount = vi.fn(
        async (write: (lock: typeof fakeLock) => Promise<unknown>, options: unknown) => {
          void options
          return { sessionEnded: true, result: await write(fakeLock) }
        },
      )
      renderSelfWith(writeOwnAccount)
      await editOwnName()

      await waitFor(() => expect(writeOwnAccount).toHaveBeenCalledTimes(1))
      expect(writeOwnAccount.mock.calls[0][1]).toEqual({ deactivates: false })
      expect(vi.mocked(updateUser).mock.calls[0]).toEqual([
        'gav-user-1',
        { name: 'Meu nome novo' },
        fakeLock,
      ])
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Salvar usuário GAV' })).toBeEnabled(),
      )
      expect(routerMocks.navigate).not.toHaveBeenCalled()
      expect(notify.success).not.toHaveBeenCalled()
      expect(notify.error).not.toHaveBeenCalled()
    })

    it('sessão encerrada durante o PATCH da própria conta (SessionEndedError): sem "Não foi possível salvar"', async () => {
      const writeOwnAccount = vi.fn(() => Promise.reject(new SessionEndedError()))
      renderSelfWith(writeOwnAccount)
      await editOwnName()

      await waitFor(() => expect(writeOwnAccount).toHaveBeenCalledTimes(1))
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Salvar usuário GAV' })).toBeEnabled(),
      )
      expect(notify.error).not.toHaveBeenCalled()
      expect(routerMocks.navigate).not.toHaveBeenCalled()
    })

    it('resposta perdida no PATCH da própria conta com a sessão de pé: "não foi possível confirmar" e relê o usuário', async () => {
      vi.mocked(updateUser)
        .mockReset()
        .mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
      renderSelf()
      await editOwnName()

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Não foi possível salvar',
          'Não foi possível confirmar a alteração; confira o usuário.',
        ),
      )
      await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
      expect(routerMocks.navigate).not.toHaveBeenCalled()
    })

    it('resposta perdida, releitura com outra mudança e Salvar sem editar: o rebase evita reenviar o valor velho', async () => {
      // A→B perdida (o servidor aplicou B) e outro admin mudou o telefone.
      vi.mocked(updateUser)
        .mockReset()
        .mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
      vi.mocked(getUser)
        .mockReset()
        .mockResolvedValueOnce(loadedUser())
        .mockResolvedValueOnce(loadedUser({ name: 'Meu nome novo', phone: '11988887777' }))
      renderSelf()
      await editOwnName()
      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Não foi possível salvar',
          'Não foi possível confirmar a alteração; confira o usuário.',
        ),
      )
      // O campo intocado passa ao valor do servidor; o editado fica.
      await waitFor(() => expect(screen.getByLabelText('Telefone')).toHaveValue('11988887777'))
      expect(screen.getByLabelText('Nome')).toHaveValue('Meu nome novo')

      // Salvar sem editar: a base acompanhou o servidor, nada a reenviar.
      fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
      await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalled())
      expect(updateUser).toHaveBeenCalledTimes(1)
    })

    it('PP-250: troca de e-mail com resposta perdida que o servidor aplicou: o campo volta ao atual e o próximo Salvar não reenvia', async () => {
      vi.mocked(updateUser)
        .mockReset()
        .mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
      vi.mocked(getUser)
        .mockReset()
        .mockResolvedValueOnce(loadedUser({ version: 3 }))
        .mockResolvedValue(loadedUser({ version: 4, pendingEmail: 'novo@gav.com.br' }))
      renderSelf()
      await screen.findByDisplayValue('GAV Original')
      fireEvent.change(screen.getByLabelText('E-mail'), {
        target: { value: ' Novo@gav.com.br ' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
      await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))

      // O pedido chegou: o campo volta ao e-mail atual do servidor, sem colisão.
      await waitFor(() => expect(screen.getByLabelText('E-mail')).toHaveValue('gav@example.com'))
      expect(await screen.findByTestId('pending-email-notice')).toHaveTextContent('novo@gav.com.br')
      expect(notify.warning).not.toHaveBeenCalled()

      // Salvar sem editar: nada de reenviar o e-mail (o link já enviado vale).
      fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
      await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalled())
      expect(updateUser).toHaveBeenCalledTimes(1)
    })

    it('resposta do PATCH sem perfil resolvível contra os perfis GAV: o perfil fica e o próximo salvamento segue', async () => {
      // A resposta traz o perfil só pelo nome, e um nome fora dos perfis GAV:
      // `resolveRoleId` dá '' — o perfil da tela não pode virar ''.
      vi.mocked(updateUser)
        .mockReset()
        .mockResolvedValue(
          loadedUser({
            name: 'Meu nome novo',
            roleId: null as never,
            role: 'PERFIL_FORA_DA_LISTA' as never,
          }),
        )
      renderSelf()
      await editOwnName()
      await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalledTimes(1))

      expect(screen.getByRole('combobox', { name: 'Perfil' })).toHaveValue('role-gav')
      expect(screen.getByLabelText('Nome')).toHaveValue('Meu nome novo')
      // Perfil vazio bloquearia o botão (`!roleId`): o salvamento seguinte sai.
      fireEvent.change(screen.getByLabelText('Telefone'), { target: { value: '11988887777' } })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
      expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ phone: '11988887777' })
    })

    it.each([
      ['antes do PATCH', true],
      ['durante o PATCH', false],
    ])(
      'GET antigo do detalhe que sai %s e chega depois do onSuccess: não reverte o nome',
      async (_when, beforePatch) => {
        const queryClient = createTestQueryClient()
        let releaseStaleGet!: () => void
        const staleGet = new Promise<User>((resolve) => {
          releaseStaleGet = () => resolve(loadedUser())
        })
        let releasePatch!: () => void
        const patch = new Promise<User>((resolve) => {
          releasePatch = () => resolve(loadedUser({ name: 'Meu nome novo' }))
        })
        vi.mocked(getUser)
          .mockReset()
          .mockResolvedValueOnce(loadedUser())
          .mockReturnValueOnce(staleGet)
          .mockResolvedValue(loadedUser({ name: 'Meu nome novo' }))
        vi.mocked(updateUser).mockReset().mockReturnValue(patch)
        renderWithProviders(<GavUserPage />, {
          queryClient,
          user: paganaUser({
            id: 'gav-user-1',
            permissions: ['canManageUsers', 'canManageCompanyMembers', 'canViewCompanyStructure'],
          }),
        })
        const refetchStale = () =>
          void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('gav-user-1') })

        await screen.findByDisplayValue('GAV Original')
        if (beforePatch) {
          refetchStale()
          await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
        }
        fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Meu nome novo' } })
        fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
        await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
        if (!beforePatch) {
          refetchStale()
          await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
        }
        releasePatch()
        await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalledTimes(1))

        // A conta de ANTES do PATCH chega agora: descartada.
        releaseStaleGet()
        await staleGet
        await new Promise((resolve) => setTimeout(resolve, 0))
        expect(queryClient.getQueryData<User>(queryKeys.users.detail('gav-user-1'))?.name).toBe(
          'Meu nome novo',
        )
        expect(screen.getByLabelText('Nome')).toHaveValue('Meu nome novo')
        // E a base acompanhou a resposta: salvar sem editar não reenvia nada.
        fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
        await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalledTimes(2))
        expect(updateUser).toHaveBeenCalledTimes(1)
      },
    )

    it('o rebase da resposta parte do que foi enviado: o digitado durante o PATCH fica', async () => {
      let releasePatch!: () => void
      vi.mocked(updateUser)
        .mockReset()
        .mockReturnValue(
          new Promise<User>((resolve) => {
            // O servidor normaliza o nome enviado.
            releasePatch = () => resolve(loadedUser({ name: 'Meu Nome Novo' }))
          }),
        )
      renderSelf()
      await editOwnName()
      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
      fireEvent.change(screen.getByLabelText('Telefone'), { target: { value: '11988887777' } })
      releasePatch()
      await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalledTimes(1))

      expect(screen.getByLabelText('Nome')).toHaveValue('Meu Nome Novo')
      expect(screen.getByLabelText('Telefone')).toHaveValue('11988887777')
    })

    it('resposta perdida e a releitura falha: as edições ficam na tela e o Salvar segue habilitado', async () => {
      const queryClient = createTestQueryClient()
      vi.mocked(updateUser)
        .mockReset()
        .mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
        .mockResolvedValue(loadedUser({ name: 'Meu nome novo' }))
      vi.mocked(getUser)
        .mockReset()
        .mockResolvedValueOnce(loadedUser())
        .mockRejectedValueOnce(new ApiError({ message: 'offline' }))
      renderSelf(queryClient)
      await editOwnName()
      await waitFor(() =>
        expect(queryClient.getQueryState(queryKeys.users.detail('gav-user-1'))?.status).toBe(
          'error',
        ),
      )

      expect(screen.getByLabelText('Nome')).toHaveValue('Meu nome novo')
      const saveButton = screen.getByRole('button', { name: 'Salvar usuário GAV' })
      await waitFor(() => expect(saveButton).toBeEnabled())
      fireEvent.click(saveButton)
      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
      expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ name: 'Meu nome novo' })
    })

    it('campo fora do corpo do PATCH (telefone que a API omite): o digitado não é limpo pela resposta', async () => {
      // A API desta conta omite o telefone (`undefined`): ele não entra no
      // corpo, e a resposta também não o traz.
      vi.mocked(getUser)
        .mockReset()
        .mockResolvedValue({ ...loadedUser(), phone: undefined })
      vi.mocked(updateUser)
        .mockReset()
        .mockResolvedValue({ ...loadedUser({ name: 'Meu nome novo' }), phone: undefined })
      renderSelf()
      await screen.findByDisplayValue('GAV Original')
      fireEvent.change(screen.getByLabelText('Telefone'), { target: { value: '11988887777' } })
      await editOwnName()
      await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalledTimes(1))

      expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ name: 'Meu nome novo' })
      expect(screen.getByLabelText('Nome')).toHaveValue('Meu nome novo')
      expect(screen.getByLabelText('Telefone')).toHaveValue('11988887777')
    })

    it('segue editando nome, e-mail e telefone, sem mandar perfil nem situação', async () => {
      renderSelf()
      await screen.findByDisplayValue('GAV Original')
      fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Meu nome novo' } })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
      expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ name: 'Meu nome novo' })
      expect(setUserMembership).not.toHaveBeenCalled()
      expect(setUserCities).not.toHaveBeenCalled()
    })
  })
  it('mostra o rótulo do perfil no seletor e o nome técnico como legenda', async () => {
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    const select = screen.getByRole('combobox', { name: 'Perfil' })
    expect(select).toHaveValue('role-gav')
    expect(within(select).getByRole('option', { name: 'Central GAV' })).toBeInTheDocument()
    expect(screen.getByText('GAV_CENTRAL')).toBeInTheDocument()
  })
  describe('campo de IDs de cidades', () => {
    it('aceita a vírgula do ID seguinte e só vira lista ao sair do campo', async () => {
      renderEditor(true)
      await screen.findByDisplayValue('GAV Original')
      const field = screen.getByLabelText('IDs de cidades explícitas (fallback técnico)')

      fireEvent.focus(field)
      fireEvent.change(field, { target: { value: 'city-a,' } })
      expect(field).toHaveValue('city-a,')
      fireEvent.change(field, { target: { value: 'city-a,city-b' } })
      expect(field).toHaveValue('city-a,city-b')

      fireEvent.blur(field)
      await save()
      expect(setUserCities).toHaveBeenCalledWith('gav-user-1', ['city-a', 'city-b'])
    })

    it('Enter confirma o texto sem enviar o formulário', async () => {
      renderEditor(true)
      await screen.findByDisplayValue('GAV Original')
      const field = screen.getByLabelText('IDs de cidades explícitas (fallback técnico)')
      fireEvent.focus(field)
      fireEvent.change(field, { target: { value: 'city-a' } })
      fireEvent.keyDown(field, { key: 'Enter' })
      expect(setUserCities).not.toHaveBeenCalled()
      expect(routerMocks.navigate).not.toHaveBeenCalled()
    })
  })
  it('edição só de cidades não dispara PATCH vazio', async () => {
    renderEditor(true)
    await screen.findByDisplayValue('GAV Original')
    const field = screen.getByLabelText('IDs de cidades explícitas (fallback técnico)')
    fireEvent.change(field, { target: { value: 'city-a' } })
    fireEvent.blur(field)
    await save()
    expect(updateUser).not.toHaveBeenCalled()
    expect(setUserCities).toHaveBeenCalledWith('gav-user-1', ['city-a'])
  })
  it('não oferece remover um vínculo já salvo a quem não é superadmin Pagana', async () => {
    vi.mocked(listUserMemberships).mockResolvedValue([
      {
        companyId: 'company-1',
        companyName: 'Empresa Um',
        active: true,
        allUnits: true,
        unitIds: [],
      },
    ])
    renderWithProviders(<GavUserPage />, {
      user: paganaUser({
        pagana: false,
        permissions: ['canManageUsers', 'canManageCompanyMembers', 'canViewCompanyStructure'],
      }),
    })
    await screen.findByText('Empresa Um')
    expect(screen.queryByRole('button', { name: 'Remover Empresa Um' })).not.toBeInTheDocument()
  })
  it('PP-385: oferece revogar a ativa e a vencida (limpar) — nada para a revogada', async () => {
    vi.mocked(listUserGrants).mockImplementation(
      grantsServer([
        {
          id: 'expired',
          permission: 'canManageUsers',
          expiresAt: '2020-01-01T00:00:00Z',
          grantedVia: null,
          grantedBy: null,
          status: 'EXPIRED',
        },
        {
          id: 'revoked',
          permission: 'canManageUsers',
          expiresAt: null,
          grantedVia: null,
          grantedBy: null,
          status: 'REVOKED',
          revokedAt: '2026-09-01T12:00:00Z',
          revokedBy: null,
        },
        {
          id: 'active',
          permission: 'canManageUsers',
          expiresAt: null,
          grantedVia: null,
          grantedBy: null,
          status: 'ACTIVE',
        },
      ]),
    )
    renderEditor()
    await screen.findByText(/Vencida em /)
    // A revogada não aparece na seção (e o histórico abre em "Ativas").
    expect(screen.queryByText('Revogada')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Revogar Gerenciar usuários' })).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /^Remover Gerenciar/ })).not.toBeInTheDocument()
  })
  it('PP-385: o histórico abre em "Ativas"; a seção de adicionais lê tudo e não conta à parte', async () => {
    renderEditor()
    await screen.findByText('Histórico de concessões')
    await waitFor(() =>
      expect(listUserGrants).toHaveBeenCalledWith('gav-user-1', {
        status: 'ACTIVE',
        limit: 200,
        offset: 0,
      }),
    )
    expect(listUserGrants).toHaveBeenCalledWith('gav-user-1', {
      status: 'ACTIVE',
      limit: 20,
      offset: 0,
    })
    expect(listUserGrants).not.toHaveBeenCalledWith('gav-user-1', { status: 'ACTIVE', limit: 1 })
  })
  it('mostra rótulo da cidade adicionada a partir de uma sala', async () => {
    vi.mocked(listUserMemberships).mockResolvedValue([
      {
        companyId: 'company-1',
        companyName: 'Empresa Um',
        active: true,
        allUnits: true,
        unitIds: [],
      },
    ])
    vi.mocked(listBusinessUnits).mockResolvedValue({
      items: [
        {
          id: 'unit-1',
          name: 'Sala Um',
          companyId: 'company-1',
          active: true,
          activatable: true,
          cityId: 'city-new',
          city: { id: 'city-new', name: 'Gramado', uf: 'RS' },
        },
      ],
      total: 1,
      limit: 1,
      offset: 0,
    })
    renderEditor(true)
    await screen.findByText('Empresa Um')
    fireEvent.click(screen.getByRole('button', { name: 'Escolher salas específicas' }))
    await screen.findByLabelText('Adicionar cidade das salas exibidas')
    fireEvent.change(screen.getByLabelText('Adicionar cidade das salas exibidas'), {
      target: { value: 'city-new' },
    })
    expect(screen.getByRole('button', { name: 'Remover cidade Gramado - RS' })).toBeInTheDocument()
  })
  async function create(structure = false) {
    routerMocks.useParams.mockReturnValue({})
    renderEditor(structure)
    await screen.findByText('Central GAV')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Novo GAV' } })
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'new@example.com' } })
    fireEvent.change(screen.getByLabelText('Senha inicial'), { target: { value: '12345678' } })
    if (structure) {
      const cityIdsField = screen.getByLabelText('IDs de cidades explícitas (fallback técnico)')
      fireEvent.change(cityIdsField, { target: { value: 'city-new' } })
      fireEvent.blur(cityIdsField)
    }
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(createUser).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalledWith('/usuarios/gav-user-1'))
  }
  it('cria sem escrever estrutura quando o operador não possui permissão', async () => {
    await create()
    expect(setUserCities).not.toHaveBeenCalled()
    expect(setUserMembership).not.toHaveBeenCalled()
  })
  it('avisa que a conta foi criada quando a estrutura falha, sem repetir POST', async () => {
    vi.mocked(setUserCities).mockRejectedValueOnce(new Error('403'))
    await create(true)
    expect(notify.warning).toHaveBeenCalledWith(
      'Usuário criado; vínculos não concluídos',
      expect.any(String),
    )
    expect(createUser).toHaveBeenCalledTimes(1)
  })
})

describe('GavUserPage — e-mail validado (PP-248)', () => {
  const admin = () =>
    paganaUser({ permissions: ['canManageUsers'], capabilities: withCapabilities() })

  it('mostra "Não validado" ao lado do e-mail para o administrador', async () => {
    vi.mocked(getUser).mockResolvedValue(
      loadedUser({ emailVerified: false, emailVerifiedAt: null }),
    )
    renderWithProviders(<GavUserPage />, { user: admin() })

    expect(await screen.findByText('Não validado')).toBeInTheDocument()
    expect(screen.queryByText('Validado')).toBeNull()
    // O badge fica fora do <label>: o nome do campo não muda.
    expect(screen.getByLabelText('E-mail')).toHaveValue('gav@example.com')
  })

  it('mostra "Validado" com o e-mail confirmado', async () => {
    vi.mocked(getUser).mockResolvedValue(
      loadedUser({ emailVerified: true, emailVerifiedAt: '2026-10-01T00:00:00.000Z' }),
    )
    renderWithProviders(<GavUserPage />, { user: admin() })
    expect(await screen.findByText('Validado')).toBeInTheDocument()
  })

  it('sem e-mail, ou numa API sem o campo, não indica nada', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ email: null, emailVerified: false }))
    const { unmount } = renderWithProviders(<GavUserPage />, { user: admin() })
    await screen.findByDisplayValue('GAV Original')
    expect(screen.getByLabelText('E-mail')).toHaveValue('')
    expect(screen.queryByTestId('email-verified-badge')).toBeNull()
    unmount()

    vi.mocked(getUser).mockResolvedValue(loadedUser())
    renderWithProviders(<GavUserPage />, { user: admin() })
    expect(await screen.findByDisplayValue('gav@example.com')).toBeInTheDocument()
    expect(screen.queryByTestId('email-verified-badge')).toBeNull()
  })
})

describe('GavUserPage — e-mail é o login (PP-250)', () => {
  const admin = () =>
    paganaUser({ permissions: ['canManageUsers'], capabilities: withCapabilities() })

  function renderEdit() {
    renderWithProviders(<GavUserPage />, { user: admin() })
  }

  async function changeEmailAndSave(value: string) {
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
  }

  it('a criação manda o e-mail e NÃO manda login', async () => {
    routerMocks.useParams.mockReturnValue({})
    renderEdit()
    await screen.findByText('Central GAV')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Novo GAV' } })
    fireEvent.change(screen.getByLabelText('E-mail'), {
      target: { value: '  Novo@Example.com ' },
    })
    fireEvent.change(screen.getByLabelText('Senha inicial'), { target: { value: '12345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(createUser).toHaveBeenCalledTimes(1))
    const body = vi.mocked(createUser).mock.calls[0][0]
    expect(body).not.toHaveProperty('login')
    expect(body.email).toBe('Novo@Example.com')
  })

  it('a criação sem e-mail não sai', async () => {
    routerMocks.useParams.mockReturnValue({})
    renderEdit()
    await screen.findByText('Central GAV')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Novo GAV' } })
    fireEvent.change(screen.getByLabelText('Senha inicial'), { target: { value: '12345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    expect(await screen.findByText('Informe um e-mail válido.')).toBeInTheDocument()
    expect(createUser).not.toHaveBeenCalled()
  })

  it('a criação com 409 EMAIL_TAKEN mostra o motivo no campo e no toast', async () => {
    vi.mocked(createUser).mockRejectedValueOnce(
      new ApiError({
        op: 'user.create',
        status: 409,
        code: 'EMAIL_TAKEN',
        userMessage: 'x',
        technicalMessage: 'Email already in use',
      }),
    )
    routerMocks.useParams.mockReturnValue({})
    renderEdit()
    await screen.findByText('Central GAV')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Novo GAV' } })
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'usado@example.com' } })
    fireEvent.change(screen.getByLabelText('Senha inicial'), { target: { value: '12345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))

    const message = 'Este e-mail já está em uso por outra conta.'
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true')
    expect(notify.error).toHaveBeenCalledWith('Não foi possível salvar', message)
    // Editar o campo tira o aviso.
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'outro@example.com' } })
    expect(screen.queryByText(message, { selector: '[role="alert"]' })).toBeNull()
  })

  it('trocar o e-mail manda só `email` e mostra a troca pendente da resposta', async () => {
    vi.mocked(updateUser).mockResolvedValueOnce(loadedUser({ pendingEmail: 'novo@gav.com.br' }))
    renderEdit()
    await changeEmailAndSave('novo@gav.com.br')

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ email: 'novo@gav.com.br' })
    // O campo volta ao e-mail ATUAL (o da resposta): o novo só vale depois
    // de confirmado, e o aviso diz isso.
    await waitFor(() => expect(screen.getByLabelText('E-mail')).toHaveValue('gav@example.com'))
    const notice = await screen.findByTestId('pending-email-notice')
    expect(notice).toHaveTextContent('Aguardando confirmação: novo@gav.com.br')
    expect(notice).toHaveTextContent('o e-mail atual continua valendo para entrar')
    expect(notify.info).toHaveBeenCalledWith(
      'Confirmação de e-mail enviada',
      expect.stringContaining('novo@gav.com.br'),
    )
  })

  it('PP-250: conta INATIVA — o aviso e o toast não afirmam o envio (o link sai na reativação)', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ active: false }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      loadedUser({ active: false, pendingEmail: 'novo@gav.com.br' }),
    )
    renderEdit()
    await changeEmailAndSave('novo@gav.com.br')

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    const notice = await screen.findByTestId('pending-email-notice')
    expect(notice).toHaveTextContent(
      'o link de confirmação será enviado quando a conta for reativada',
    )
    expect(notice).not.toHaveTextContent('Enviamos')
    expect(notify.info).toHaveBeenCalledWith(
      'Troca de e-mail pendente',
      expect.stringContaining('quando a conta for reativada'),
    )
    expect(notify.info).not.toHaveBeenCalledWith('Confirmação de e-mail enviada', expect.anything())
  })

  it('PP-250: mudança só de caixa com troca já pendente — grava direto, sem "link enviado"', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ pendingEmail: 'pendente@gav.com.br' }))
    // A API grava a caixa nova direto e deixa a pendência como estava.
    vi.mocked(updateUser).mockResolvedValueOnce(
      loadedUser({ email: 'GAV@example.com', pendingEmail: 'pendente@gav.com.br' }),
    )
    renderEdit()
    await screen.findByTestId('pending-email-notice')
    await changeEmailAndSave('GAV@example.com')

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ email: 'GAV@example.com' })
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Usuário atualizado', expect.any(String)),
    )
    expect(notify.info).not.toHaveBeenCalledWith('Confirmação de e-mail enviada', expect.anything())
  })

  it('PP-419: conta sem e-mail — ajuda própria; o e-mail cadastrado vale na hora, sem "troca pendente"', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ email: null }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      loadedUser({ email: 'novo@gav.com.br', emailVerified: false }),
    )
    renderEdit()
    await screen.findByDisplayValue('GAV Original')
    expect(
      screen.getByText(
        'O e-mail passa a valer na hora. Se a validação de e-mail estiver ativa, enviaremos um link para validá-lo.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/só passa a valer depois de confirmado/)).toBeNull()
    await changeEmailAndSave('novo@gav.com.br')

    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith(
        'E-mail cadastrado',
        'novo@gav.com.br já é o e-mail de entrada. Se a validação de e-mail estiver ativa, enviamos um link para validá-lo.',
      ),
    )
    expect(notify.info).not.toHaveBeenCalledWith('Confirmação de e-mail enviada', expect.anything())
  })

  it('PP-419: mudança só de caixa numa conta com e-mail — só "Usuário atualizado", sem link', async () => {
    vi.mocked(updateUser).mockResolvedValueOnce(loadedUser({ email: 'GAV@example.com' }))
    renderEdit()
    await changeEmailAndSave('GAV@example.com')

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Usuário atualizado', expect.any(String)),
    )
    expect(notify.info).not.toHaveBeenCalled()
  })

  it('PP-250: mudança só de caixa numa conta ativa, ainda não validada e sem troca pendente — link novo para a grafia nova', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ emailVerified: false }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      loadedUser({ email: 'GAV@example.com', emailVerified: false }),
    )
    renderEdit()
    await screen.findByDisplayValue('GAV Original')
    await changeEmailAndSave('GAV@example.com')

    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith(
        'E-mail atualizado',
        'Se a validação de e-mail estiver ativa, enviamos um link de validação para GAV@example.com; o link anterior deixou de valer.',
      ),
    )
  })

  it('PP-250: mudança só de caixa numa conta inativa ainda não validada — o link sai na reativação', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ emailVerified: false, active: false }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      loadedUser({ email: 'GAV@example.com', emailVerified: false, active: false }),
    )
    renderEdit()
    await screen.findByDisplayValue('GAV Original')
    await changeEmailAndSave('GAV@example.com')

    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith(
        'E-mail atualizado',
        'Se a validação de e-mail estiver ativa, o link de validação será enviado quando a conta for reativada.',
      ),
    )
    expect(notify.info).not.toHaveBeenCalledWith(
      'E-mail atualizado',
      expect.stringContaining('enviamos um link'),
    )
  })

  it('PP-250: mudança só de caixa numa conta ainda não validada COM troca pendente — sem link', async () => {
    vi.mocked(getUser).mockResolvedValue(
      loadedUser({ emailVerified: false, pendingEmail: 'pendente@gav.com.br' }),
    )
    vi.mocked(updateUser).mockResolvedValueOnce(
      loadedUser({
        email: 'GAV@example.com',
        emailVerified: false,
        pendingEmail: 'pendente@gav.com.br',
      }),
    )
    renderEdit()
    await screen.findByTestId('pending-email-notice')
    await changeEmailAndSave('GAV@example.com')

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Usuário atualizado', expect.any(String)),
    )
    expect(notify.info).not.toHaveBeenCalled()
  })

  it('PP-419: conta inativa sem e-mail — a ajuda e o aviso não prometem link: ele sai na reativação', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ email: null, active: false }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      loadedUser({ email: 'novo@gav.com.br', emailVerified: false, active: false }),
    )
    renderEdit()
    await screen.findByDisplayValue('GAV Original')
    expect(
      screen.getByText(
        'O e-mail passa a valer na hora. Se a validação de e-mail estiver ativa, o link de validação será enviado quando a conta for reativada.',
      ),
    ).toBeInTheDocument()
    await changeEmailAndSave('novo@gav.com.br')

    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith(
        'E-mail cadastrado',
        'novo@gav.com.br já é o e-mail de entrada. Se a validação de e-mail estiver ativa, o link de validação será enviado quando a conta for reativada.',
      ),
    )
  })

  it('mostra a troca pendente que já vem do servidor', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ pendingEmail: 'pendente@gav.com.br' }))
    renderEdit()
    expect(await screen.findByTestId('pending-email-notice')).toHaveTextContent(
      'Aguardando confirmação: pendente@gav.com.br',
    )
  })

  it('"Cancelar troca": confirma, manda `{ cancelPendingEmail: true, version }` com o campo intocado e tira a pendência', async () => {
    vi.mocked(getUser).mockResolvedValue(
      loadedUser({ version: 4, pendingEmail: 'pendente@gav.com.br' }),
    )
    vi.mocked(updateUser).mockResolvedValueOnce(loadedUser({ version: 5, pendingEmail: null }))
    renderEdit()
    const notice = await screen.findByTestId('pending-email-notice')

    fireEvent.click(within(notice).getByRole('button', { name: 'Cancelar troca' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancelar a troca de e-mail?' })
    expect(dialog).toHaveTextContent('pendente@gav.com.br')
    expect(dialog).toHaveTextContent('deixa de funcionar')
    expect(updateUser).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar troca' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual([
      'gav-user-1',
      { cancelPendingEmail: true, version: 4 },
    ])
    await waitFor(() => expect(screen.queryByTestId('pending-email-notice')).toBeNull())
    expect(notify.success).toHaveBeenCalledWith(
      'Troca de e-mail cancelada',
      expect.stringContaining('pendente@gav.com.br'),
    )
    // Retirada feita aqui: nada de aviso de colisão com outro administrador.
    expect(notify.warning).not.toHaveBeenCalled()
    expect(screen.getByLabelText('E-mail')).toHaveValue('gav@example.com')

    // O próximo "Salvar" leva a versão nova.
    vi.mocked(updateUser).mockReturnValueOnce(new Promise(() => {}))
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'GAV Novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
    expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ name: 'GAV Novo', version: 5 })
  })

  it('"Cancelar troca" com 409 USER_VERSION_CONFLICT: avisa e relê a conta', async () => {
    vi.mocked(getUser).mockResolvedValue(
      loadedUser({ version: 4, pendingEmail: 'pendente@gav.com.br' }),
    )
    vi.mocked(updateUser).mockRejectedValueOnce(
      new ApiError({
        op: 'user.update',
        status: 409,
        code: 'USER_VERSION_CONFLICT',
        userMessage: 'x',
        technicalMessage: 'stale version',
      }),
    )
    renderEdit()
    const notice = await screen.findByTestId('pending-email-notice')
    const getsBefore = vi.mocked(getUser).mock.calls.length
    fireEvent.click(within(notice).getByRole('button', { name: 'Cancelar troca' }))
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancelar troca' }),
    )

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível cancelar a troca',
        expect.stringContaining('alterado por outra pessoa'),
      ),
    )
    expect(notify.error).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(vi.mocked(getUser).mock.calls.length).toBeGreaterThan(getsBefore))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('"Cancelar troca" só aparece com um e-mail atual na conta', async () => {
    vi.mocked(getUser).mockResolvedValue(
      loadedUser({ email: null, pendingEmail: 'pendente@gav.com.br' }),
    )
    renderEdit()
    const notice = await screen.findByTestId('pending-email-notice')
    expect(within(notice).queryByRole('button', { name: 'Cancelar troca' })).toBeNull()
  })

  it('não deixa apagar o e-mail de uma conta que tem um (a credencial não se apaga)', async () => {
    renderEdit()
    await changeEmailAndSave('   ')
    expect(await screen.findByText('Informe um e-mail válido.')).toBeInTheDocument()
    expect(updateUser).not.toHaveBeenCalled()
  })

  it.each([
    ['EMAIL_TAKEN', 'Este e-mail já está em uso por outra conta.', true],
    [
      'EMAIL_CHANGE_UNAVAILABLE',
      'A troca de e-mail não está disponível neste ambiente, porque a confirmação por e-mail está desligada. Nada foi alterado.',
      false,
    ],
  ])('a troca recusada com 409 %s explica o motivo', async (code, message, onField) => {
    vi.mocked(updateUser).mockRejectedValueOnce(
      new ApiError({
        op: 'user.update',
        status: 409,
        code,
        userMessage: 'x',
        technicalMessage: 'x',
      }),
    )
    renderEdit()
    await changeEmailAndSave('novo@gav.com.br')
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Não foi possível salvar', message),
    )
    if (onField) {
      expect(screen.getByRole('alert')).toHaveTextContent(message)
    } else {
      expect(screen.queryByRole('alert')).toBeNull()
    }
    expect(screen.queryByTestId('pending-email-notice')).toBeNull()
  })
})

describe('GavUserPage — e-mail legado fora da regra local (PP-250)', () => {
  const admin = () =>
    paganaUser({ permissions: ['canManageUsers'], capabilities: withCapabilities() })

  it.each(['ana@gav.com.', 'ana@gav.c'])(
    'o e-mail já salvo (%s) não trava a edição dos outros campos',
    async (legacy) => {
      vi.mocked(getUser).mockResolvedValue(loadedUser({ email: legacy }))
      renderWithProviders(<GavUserPage />, { user: admin() })
      await screen.findByDisplayValue('GAV Original')
      fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nome novo' } })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))

      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
      // O e-mail intocado não vai no PATCH.
      expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ name: 'Nome novo' })
      expect(screen.queryByText('Informe um e-mail válido.')).toBeNull()
    },
  )

  it('o campo "E-mail" é texto (sem punycode do Chrome), com teclado de e-mail', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser())
    renderWithProviders(<GavUserPage />, { user: admin() })
    await screen.findByDisplayValue('GAV Original')
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('inputmode', 'email')
  })

  it('só a caixa corrigida (Ana@Gav.c → ana@gav.c) vai no PATCH, sem travar no formato', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ email: 'Ana@Gav.c' }))
    renderWithProviders(<GavUserPage />, { user: admin() })
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@gav.c' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toMatchObject({ email: 'ana@gav.c' })
    expect(screen.queryByText('Informe um e-mail válido.')).toBeNull()
  })

  it('um endereço NOVO fora da regra continua barrado', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ email: 'ana@gav.c' }))
    renderWithProviders(<GavUserPage />, { user: admin() })
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'outra@gav.c' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))

    expect(await screen.findByText('Informe um e-mail válido.')).toBeInTheDocument()
    expect(updateUser).not.toHaveBeenCalled()
  })
})

describe('GavUserPage — concorrência otimista (PP-240)', () => {
  function renderEditor() {
    return renderWithProviders(<GavUserPage />, {
      user: paganaUser({ permissions: ['canManageUsers'] }),
    })
  }
  const versionConflict = () =>
    new ApiError({ message: 'conflito de versão', status: 409, code: 'USER_VERSION_CONFLICT' })

  it('o PATCH leva a `version` lida no GET, junto só do campo alterado', async () => {
    vi.mocked(getUser).mockResolvedValue(loadedUser({ version: 7 }))
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nome novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ name: 'Nome novo', version: 7 })
  })

  it('sem `version` na resposta (API antiga), o PATCH sai sem a precondição', async () => {
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nome novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ name: 'Nome novo' })
  })

  it('depois de um 409, relê a conta, mantém o digitado e o próximo "Salvar" leva a versão nova', async () => {
    // Outro administrador salvou OUTRO campo (telefone) entre o GET e o PATCH:
    // não colide com o nome editado aqui, então a versão nova pode ser usada.
    let reads = 0
    vi.mocked(getUser).mockImplementation(async () => {
      reads += 1
      return reads === 1
        ? loadedUser({ version: 7 })
        : loadedUser({ version: 8, phone: '11999990000' })
    })
    vi.mocked(updateUser).mockRejectedValueOnce(versionConflict())
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nome novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toMatchObject({ version: 7 })
    expect(notify.error).toHaveBeenCalledWith(
      'Não foi possível salvar',
      expect.stringContaining('alterado por outra pessoa'),
    )
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('Nome')).toHaveValue('Nome novo')

    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
    expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ name: 'Nome novo', version: 8 })
  })

  it('colisão: o servidor mudou o MESMO campo editado aqui — avisa e não avança a versão', async () => {
    const queryClient = createTestQueryClient()
    vi.mocked(getUser).mockResolvedValue(loadedUser({ version: 7 }))
    renderWithProviders(<GavUserPage />, {
      user: paganaUser({ permissions: ['canManageUsers'] }),
      queryClient,
    })
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nome daqui' } })

    vi.mocked(getUser).mockResolvedValue(loadedUser({ version: 8, name: 'Nome de lá' }))
    await act(async () => {
      await queryClient.invalidateQueries()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(notify.warning).toHaveBeenCalledWith(
      'Dados alterados por outra pessoa',
      expect.any(String),
    )
    expect(screen.getByLabelText('Nome')).toHaveValue('Nome daqui')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    // Versão antiga: a API recusa (409) em vez de apagar o nome do outro admin.
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ name: 'Nome daqui', version: 7 })
  })

  it('PP-250: outro admin pediu OUTRA troca de e-mail enquanto este editava o e-mail — colisão, a versão não avança', async () => {
    // Admin B pediu x@ entre o GET e o PATCH de A: a resposta de B não muda o
    // `email`, só o `pendingEmail` (e a versão).
    let reads = 0
    vi.mocked(getUser).mockImplementation(async () => {
      reads += 1
      return reads === 1
        ? loadedUser({ version: 7 })
        : loadedUser({ version: 8, pendingEmail: 'x@gav.com.br' })
    })
    vi.mocked(updateUser).mockRejectedValueOnce(versionConflict())
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'y@gav.com.br' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Dados alterados por outra pessoa',
        expect.any(String),
      ),
    )
    expect(screen.getByLabelText('E-mail')).toHaveValue('y@gav.com.br')

    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
    // Versão antiga: a API recusa em vez de trocar o pedido de B pelo de A.
    expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ email: 'y@gav.com.br', version: 7 })
  })

  it('PP-250: troca pendente nova sem o e-mail editado aqui não é colisão', async () => {
    let reads = 0
    vi.mocked(getUser).mockImplementation(async () => {
      reads += 1
      return reads === 1
        ? loadedUser({ version: 7 })
        : loadedUser({ version: 8, pendingEmail: 'x@gav.com.br' })
    })
    vi.mocked(updateUser).mockRejectedValueOnce(versionConflict())
    renderEditor()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nome novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))

    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
    expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ name: 'Nome novo', version: 8 })
    expect(notify.warning).not.toHaveBeenCalled()
  })
})

describe('GavUserPage — perfil governa o usuário (PP-367)', () => {
  function renderPage() {
    return renderWithProviders(<GavUserPage />, {
      user: paganaUser({
        permissions: ['canManageUsers'],
        capabilities: withCapabilities(),
      }),
    })
  }
  function profileError(status: number, code: string) {
    return new ApiError({
      op: 'user.update',
      status,
      code,
      userMessage: 'x',
      technicalMessage: 'technical',
    })
  }

  it('não existe mais "Conceder por perfil" nem "Perfil de origem"', async () => {
    renderPage()
    await screen.findByDisplayValue('GAV Original')
    expect(screen.queryByText('Conceder por perfil')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conceder perfil' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Perfil de origem/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Perfil' })).toBeInTheDocument()
  })

  it('criar: o perfil vem escolhido, com a lista das permissões abaixo, e o POST leva roleId', async () => {
    routerMocks.useParams.mockReturnValue({})
    renderPage()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('role-gav'))
    fireEvent.click(screen.getByRole('button', { name: /Permissões do perfil/i }))
    expect(
      await screen.findByText('Gerenciar usuários', { selector: 'li span' }),
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Novo GAV' } })
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'new@example.com' } })
    fireEvent.change(screen.getByLabelText('Senha inicial'), { target: { value: '12345678' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Perfil' }), {
      target: { value: 'role-fin' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(createUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(createUser).mock.calls[0][0]).toMatchObject({ roleId: 'role-fin' })
  })

  it('criar: só perfis GAV são oferecidos', async () => {
    routerMocks.useParams.mockReturnValue({})
    renderPage()
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    expect(within(select).queryByRole('option', { name: /Operador do Parceiro/ })).toBeNull()
  })

  it('editar: trocar o perfil mostra o diff e o aviso antes de salvar, e o PATCH leva roleId', async () => {
    renderPage()
    await screen.findByDisplayValue('GAV Original')
    expect(screen.queryByText(/sessões deste usuário/)).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Perfil' }), {
      target: { value: 'role-fin' },
    })
    expect(screen.getByTestId('profile-diff-added')).toHaveTextContent('Ver trilha de auditoria')
    expect(screen.getByTestId('profile-diff-removed')).toHaveTextContent('Gerenciar usuários')
    expect(
      screen.getByText('As sessões deste usuário serão encerradas ao salvar.'),
    ).toBeInTheDocument()
    expect(updateUser).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toMatchObject({ roleId: 'role-fin' })
  })

  it.each([
    [403, 'SUPERADMIN_REQUIRED', 'Esta ação exige um superadmin Pagana.'],
    [409, 'PROFILE_ARCHIVED', 'Este perfil foi arquivado e não pode ser atribuído.'],
    [400, 'PROFILE_KIND_MISMATCH', 'Este perfil não é compatível com o tipo desta conta.'],
    [403, 'GAV_ONLY_FLAG_ON_PARTNER', API_CODE_MESSAGES.GAV_ONLY_FLAG_ON_PARTNER],
  ])('%i %s mostra a mensagem do dicionário', async (status, code, message) => {
    // Com a sessão de pé, um 403 é recusa de domínio — sem tokens guardados o
    // tratamento comum o leria como fim de sessão e ficaria em silêncio.
    saveTokens({ accessToken: 'access', refreshToken: 'refresh' })
    onTestFinished(() => clearTokens())
    vi.mocked(updateUser).mockRejectedValueOnce(profileError(status, code))
    renderPage()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByRole('combobox', { name: 'Perfil' }), {
      target: { value: 'role-fin' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Não foi possível salvar', message),
    )
  })

  it('o 409 sem código (e-mail duplicado) mantém a mensagem atual', async () => {
    vi.mocked(updateUser).mockRejectedValueOnce(
      new ApiError({ op: 'user.update', status: 409, userMessage: 'x', technicalMessage: 't' }),
    )
    renderPage()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Outro' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível salvar',
        'Já existe outro usuário com os dados informados.',
      ),
    )
  })

  it('criar sem ser Pagana: pré-seleciona o primeiro perfil atribuível, pulando o restrito', async () => {
    routerMocks.useParams.mockReturnValue({})
    const base = {
      description: '',
      kind: 'gav' as const,
      immutable: false,
      permissions: ['canViewAudit' as const],
    }
    vi.mocked(listProfiles).mockResolvedValueOnce([
      { ...base, id: 'r-restrito', name: 'A', label: 'Restrito GAV', restricted: true },
      { ...base, id: 'r-livre', name: 'B', label: 'Livre GAV' },
    ])
    renderWithProviders(<GavUserPage />, {
      user: paganaUser({
        pagana: false,
        permissions: ['canManageUsers'],
        capabilities: withCapabilities(),
      }),
    })
    const select = await screen.findByRole('combobox', { name: 'Perfil' })
    await waitFor(() => expect(select).toHaveValue('r-livre'))
  })
})

describe('GavUserPage — permissões adicionais e troca de perfil (PP-370, PP-504)', () => {
  function renderPage(user = paganaUser({ permissions: ['canManageUsers'] })) {
    return renderWithProviders(<GavUserPage />, { user })
  }

  it('usuário da central: mostra a seção "Permissões adicionais" sem o antigo bloco avulso', async () => {
    renderPage()
    expect(
      await screen.findByRole('heading', { name: 'Permissões adicionais' }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Permissão para adicionar')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conceder permissão' })).not.toBeInTheDocument()
  })

  it('usuário de parceiro: a seção e o pedido de concessão não existem', async () => {
    vi.mocked(getUser).mockResolvedValue(
      loadedUser({ establishmentId: 'est-1', establishment: { id: 'est-1', name: 'Bar' } }),
    )
    renderPage()
    await screen.findByDisplayValue('GAV Original')
    await screen.findByText('Histórico de concessões')
    expect(screen.queryByRole('heading', { name: 'Permissões adicionais' })).not.toBeInTheDocument()
    expect(screen.queryByText('Solicitar permissão temporária')).not.toBeInTheDocument()
  })

  it('o seletor não oferece o que o perfil atual já dá', async () => {
    renderPage()
    await additionalBox(/Emitir vouchers/)
    // `role-gav` dá `canManageUsers`.
    const group = screen.getByRole('group', { name: 'Permissões a adicionar' })
    expect(within(group).queryByRole('checkbox', { name: /Gerenciar usuários/ })).toBeNull()
  })

  it('"Revogar" só aparece para a Pagana', async () => {
    vi.mocked(listUserGrants).mockImplementation(
      grantsServer([
        {
          id: 'g',
          permission: 'canViewAudit',
          expiresAt: null,
          grantedVia: 'manual',
          grantedBy: null,
          status: 'ACTIVE',
          origin: { kind: 'manual' },
        },
      ]),
    )
    renderPage(paganaUser({ pagana: false, permissions: ['canManageUsers'] }))
    await screen.findByTestId('additional-row')
    expect(screen.queryByRole('button', { name: /^Revogar/ })).not.toBeInTheDocument()
  })

  describe('perfil atual arquivado', () => {
    beforeEach(() => {
      vi.mocked(getUser).mockResolvedValue(
        loadedUser({
          roleId: 'role-old',
          role: { id: 'role-old', name: 'GAV_ANTIGO', label: 'Perfil Antigo' },
          permissions: ['canViewAudit'],
        }),
      )
    })

    it('o seletor mostra o nome do usuário como opção só de leitura', async () => {
      renderPage()
      const select = await screen.findByRole('combobox', { name: 'Perfil' })
      await waitFor(() => expect(select).toHaveValue('role-old'))
      expect(screen.getByRole('option', { name: 'Perfil Antigo (arquivado)' })).toBeDisabled()
    })

    it('salvar só o nome não manda roleId', async () => {
      renderPage()
      await screen.findByDisplayValue('GAV Original')
      fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Outro nome' } })
      // O perfil não mudou: nem diff de permissões nem aviso de sessões.
      expect(screen.queryByText(SESSIONS_ENDED_NOTICE)).toBeNull()
      expect(screen.queryByTestId('profile-diff-added')).toBeNull()
      expect(screen.queryByTestId('profile-diff-removed')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
      expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ name: 'Outro nome' })
    })

    it('sem a lista do perfil, o seletor de adicionais exclui o perfil deduzido da conta (efetivas menos adicionais)', async () => {
      renderPage()
      await additionalBox(/Emitir vouchers/)
      const group = screen.getByRole('group', { name: 'Permissões a adicionar' })
      expect(within(group).queryByRole('checkbox', { name: /Ver trilha de auditoria/ })).toBeNull()
    })

    it('a adicional em vigor não vira do perfil: vencendo antes do prazo escolhido, segue oferecida', async () => {
      // `GET /users/{id}`: `permissions` são as EFETIVAS (perfil ∪ adicionais
      // em vigor); só `additionalPermissions` separa o que veio de concessão.
      vi.mocked(getUser).mockResolvedValue(
        loadedUser({
          roleId: 'role-old',
          role: { id: 'role-old', name: 'GAV_ANTIGO', label: 'Perfil Antigo' },
          permissions: ['canViewAudit', 'canIssueVouchers'],
          additionalPermissions: ['canIssueVouchers'],
        }),
      )
      vi.mocked(listUserGrants).mockImplementation(
        grantsServer([
          {
            id: 'g-issue',
            permission: 'canIssueVouchers',
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
            grantedVia: 'manual',
            grantedBy: null,
            status: 'ACTIVE',
            origin: { kind: 'manual' },
          },
        ]),
      )
      renderPage()
      await screen.findByTestId('additional-row')
      await openAddAdditionalForm()
      fireEvent.change(screen.getByLabelText('Válida até'), {
        target: { value: '2099-01-01T00:00' },
      })
      // Vence antes de 2099: não cobre o prazo novo, então ainda se adiciona.
      expect(await additionalBox(/Emitir vouchers/)).toBeEnabled()
      const group = screen.getByRole('group', { name: 'Permissões a adicionar' })
      expect(within(group).queryByRole('checkbox', { name: /Ver trilha de auditoria/ })).toBeNull()
    })

    it('flag do perfil que também tem concessão em vigor (coveredByProfile) não é oferecida', async () => {
      // O perfil dá `canIssueVouchers` E há concessão em vigor: a flag está nas
      // duas listas da conta e a subtração a perderia.
      vi.mocked(getUser).mockResolvedValue(
        loadedUser({
          roleId: 'role-old',
          role: { id: 'role-old', name: 'GAV_ANTIGO', label: 'Perfil Antigo' },
          permissions: ['canViewAudit', 'canIssueVouchers', 'canReviewStatements'],
          additionalPermissions: ['canIssueVouchers', 'canReviewStatements'],
        }),
      )
      const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      vi.mocked(listUserGrants).mockImplementation(
        grantsServer([
          {
            id: 'g-issue',
            permission: 'canIssueVouchers',
            expiresAt: future,
            grantedVia: 'manual',
            grantedBy: null,
            status: 'ACTIVE',
            origin: { kind: 'manual' },
            coveredByProfile: true,
          },
          {
            id: 'g-review',
            permission: 'canReviewStatements',
            expiresAt: future,
            grantedVia: 'manual',
            grantedBy: null,
            status: 'ACTIVE',
            origin: { kind: 'manual' },
          },
        ]),
      )
      renderPage()
      await waitFor(() => expect(screen.getAllByTestId('additional-row')).toHaveLength(2))
      await openAddAdditionalForm()
      fireEvent.change(screen.getByLabelText('Válida até'), {
        target: { value: '2099-01-01T00:00' },
      })
      // Só adicional (vence antes do prazo): segue oferecida.
      expect(await additionalBox(/Revisar extratos/)).toBeEnabled()
      const group = screen.getByRole('group', { name: 'Permissões a adicionar' })
      // Dada pelo perfil: nunca oferecida, mesmo vencendo antes do prazo.
      expect(within(group).queryByRole('checkbox', { name: /Emitir vouchers/ })).toBeNull()
    })
  })

  it('trocar o perfil leva roleId no PATCH', async () => {
    renderPage()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByRole('combobox', { name: 'Perfil' }), {
      target: { value: 'role-fin' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ roleId: 'role-fin' })
  })

  it('409 PERMISSION_REQUIRED_BY_GRANTED na troca lista as adicionais afetadas, sem código', async () => {
    saveTokens({ accessToken: 'access', refreshToken: 'refresh' })
    onTestFinished(() => clearTokens())
    vi.mocked(updateUser).mockRejectedValueOnce(
      new ApiError({
        op: 'user.update',
        status: 409,
        code: 'PERMISSION_REQUIRED_BY_GRANTED',
        userMessage: 'x',
        technicalMessage: 'technical',
        responseBody: {
          code: 'PERMISSION_REQUIRED_BY_GRANTED',
          permissions: ['canIssueVouchers'],
        },
      }),
    )
    renderPage()
    await screen.findByDisplayValue('GAV Original')
    fireEvent.change(screen.getByRole('combobox', { name: 'Perfil' }), {
      target: { value: 'role-fin' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar usuário GAV' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível salvar',
        expect.stringContaining('Emitir vouchers'),
      ),
    )
    const message = vi.mocked(notify.error).mock.calls[0][1] as string
    expect(message).toMatch(/nada foi alterado/i)
    expect(message).not.toMatch(/PERMISSION_|canIssueVouchers/)
    // A tela segue editável (nada foi salvo, não navegou).
    expect(routerMocks.navigate).not.toHaveBeenCalled()
  })
})
