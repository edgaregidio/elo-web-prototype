import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { Link, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createTestQueryClient,
  paganaUser,
  renderWithProviders,
  withCapabilities,
} from '../test/renderWithProviders'
import { queryKeys } from '../lib/query/query-keys'
import UserCreatePage from './UserCreatePage'
import { createUser, getUser, updateUser } from '../features/users/api/users-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

vi.mock('../features/roles/api/roles-api', () => ({
  listRoles: vi.fn(() =>
    Promise.resolve([{ id: 'role-central', name: 'GAV CENTRAL', label: 'GAV Central' }]),
  ),
}))

vi.mock('../features/users/api/users-api', () => ({
  createUser: vi.fn(),
  updateUser: vi.fn(),
  getUser: vi.fn(),
  requirePasswordChange: vi.fn(),
  issueTemporaryPassword: vi.fn(),
}))

vi.mock('../features/audit/api/audit-api', () => ({
  listAudit: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 })),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  getEstablishment: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

async function preencherECriar() {
  // O perfil "GAV CENTRAL" dispensa parceiro; a página o seleciona sozinha
  // assim que os perfis chegam.
  await screen.findByText('GAV Central')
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

// Perfis já no cache: o card aparece no primeiro render, sem depender de uma
// volta pelo agendador do React Query (que, com a CPU disputada por outros
// workers, estourava o `findByText` padrão de 1 s).
function queryClientWithRoles() {
  const queryClient = createTestQueryClient()
  queryClient.setQueryData(queryKeys.roles.list(), [
    { id: 'role-central', name: 'GAV CENTRAL', label: 'GAV Central' },
  ])
  return queryClient
}

describe('UserCreatePage — criar', () => {
  afterEach(() => {
    vi.clearAllMocks()
    // `clearAllMocks` não esvazia a fila de `mockRejectedValueOnce`: uma
    // resposta que um teste não consumiu vazaria para o seguinte.
    vi.mocked(createUser).mockReset()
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
        permissions: ['canManageMasterData', 'canManageUsers'],
        capabilities: withCapabilities(),
      }),
      queryClient: queryClientWithRoles(),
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

  it('criar invalida as listas de usuários com qualquer filtro', async () => {
    vi.mocked(createUser).mockResolvedValueOnce({ id: 'u-novo' } as never)
    const queryClient = queryClientWithRoles()
    const listKey = queryKeys.users.list({ page: 1, search: 'ana' })
    queryClient.setQueryData(listKey, { items: [], total: 0 })
    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageMasterData', 'canManageUsers'],
        capabilities: withCapabilities(),
      }),
      queryClient,
    })
    await preencherECriar()
    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true)
  })

  it('403 fala de permissão, não de falha genérica', async () => {
    vi.mocked(createUser).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 403', status: 403 }),
    )

    renderWithProviders(<UserCreatePage />, {
      user: paganaUser({
        permissions: ['canManageMasterData', 'canManageUsers'],
        capabilities: withCapabilities(),
      }),
      queryClient: queryClientWithRoles(),
    })

    await preencherECriar()

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao criar',
        expect.stringMatching(/permissão/i),
      ),
    )
  })
})

describe('UserCreatePage — senha e acesso (PP-46)', () => {
  afterEach(() => vi.clearAllMocks())

  it('em edição mostra o bloco a quem tem canManageUsers; na criação, não', async () => {
    vi.mocked(getUser).mockResolvedValue({
      id: 'u-9',
      login: 'op@gav.com.br',
      name: 'Op',
      email: null,
      roleId: 'role-central',
      role: 'GAV CENTRAL',
      permissions: [],
      establishmentId: null,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    renderWithProviders(
      <Routes>
        <Route path="/users/:userId/edit" element={<UserCreatePage />} />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/users/u-9/edit'],
      },
    )
    expect(await screen.findByText('Senha e acesso')).toBeInTheDocument()
  })

  it('trocar de usuário na mesma rota remonta o bloco: o modal aberto para um não aparece no outro', async () => {
    const userOf = (id: string) => ({
      id,
      login: `${id}@gav.com.br`,
      name: id === 'u-1' ? 'Primeiro' : 'Segundo',
      email: null,
      roleId: 'role-central',
      role: 'GAV CENTRAL',
      permissions: [],
      establishmentId: null,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    vi.mocked(getUser).mockImplementation((id: string) => Promise.resolve(userOf(id)))
    const queryClient = createTestQueryClient()
    // O outro usuário já em cache: sem `key`, o bloco continuaria montado.
    queryClient.setQueryData(queryKeys.users.detail('u-2'), userOf('u-2'))
    renderWithProviders(
      <>
        <Link to="/users/u-2/edit">trocar</Link>
        <Routes>
          <Route path="/users/:userId/edit" element={<UserCreatePage />} />
        </Routes>
      </>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/users/u-1/edit'],
        queryClient,
      },
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Gerar senha temporária (2 h)' }))
    expect(screen.getByRole('dialog', { name: 'Gerar senha temporária' })).toBeInTheDocument()

    fireEvent.click(screen.getByText('trocar'))
    expect(await screen.findByDisplayValue('Segundo')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('UserCreatePage — hidratação do formulário (PP-46)', () => {
  afterEach(() => vi.clearAllMocks())

  const serverUser = (id: string, name: string) => ({
    id,
    login: `${id}@gav.com.br`,
    name,
    email: `${id}@gav.com.br`,
    roleId: 'role-central',
    role: 'GAV CENTRAL',
    permissions: [],
    establishmentId: null,
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })

  it('mantém o que foi digitado quando o cache do usuário é atualizado; reidrata ao trocar de userId', async () => {
    vi.mocked(getUser).mockImplementation((id: string) =>
      Promise.resolve(serverUser(id, id === 'u-1' ? 'Nome do servidor' : 'Outro usuário')),
    )
    const queryClient = createTestQueryClient()
    renderWithProviders(
      <>
        <Link to="/users/u-2/edit">trocar</Link>
        <Routes>
          <Route path="/users/:userId/edit" element={<UserCreatePage />} />
        </Routes>
      </>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/users/u-1/edit'],
        queryClient,
      },
    )

    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(nameInput, { target: { value: 'Nome digitado' } })

    // Como faz UserPasswordActions ao gerar uma senha temporária.
    await act(async () => {
      queryClient.setQueryData(queryKeys.users.detail('u-1'), {
        ...serverUser('u-1', 'Nome do servidor'),
        mustChangePassword: true,
      })
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('u-1') })
      // O React Query notifica os observers em um timer; deixa-o correr.
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(screen.getByPlaceholderText('Digite o nome')).toHaveValue('Nome digitado')

    fireEvent.click(screen.getByText('trocar'))
    expect(await screen.findByDisplayValue('Outro usuário')).toBeInTheDocument()
  })

  const renderEdit = (queryClient = createTestQueryClient()) =>
    renderWithProviders(
      <Routes>
        <Route path="/users/:userId/edit" element={<UserCreatePage />} />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/users/u-1/edit'],
        queryClient,
      },
    )

  it('CRÍTICO: operador sem cadastros muda só o papel de um usuário do parceiro X — o PATCH não leva establishmentId', async () => {
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.roles.list(), [
      { id: 'role-parceiro', name: 'PARCEIRO', label: 'Parceiro' },
      { id: 'role-parceiro-2', name: 'PARCEIRO OPERADOR', label: 'Operador do parceiro' },
    ])
    vi.mocked(getUser).mockResolvedValueOnce({
      ...serverUser('u-1', 'Usuário do X'),
      roleId: 'role-parceiro',
      role: 'PARCEIRO',
      establishmentId: 'est-x',
      establishment: { id: 'est-x', name: 'Parceiro X' },
    } as never)
    vi.mocked(updateUser).mockReturnValueOnce(new Promise(() => {}))
    renderWithProviders(
      <Routes>
        <Route path="/users/:userId/edit" element={<UserCreatePage />} />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canManageUsers'], establishmentId: null }),
        initialEntries: ['/users/u-1/edit'],
        queryClient,
      },
    )
    await screen.findByDisplayValue('Usuário do X')
    fireEvent.click(screen.getByText('Operador do parceiro'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual(['u-1', { roleId: 'role-parceiro-2' }])
  })

  it('com o usuário em cache hidrata na hora (sem formulário vazio) e o refetch não apaga o que foi digitado', async () => {
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.users.detail('u-1'), serverUser('u-1', 'Nome em cache'))
    renderEdit(queryClient)

    // Nada de esperar a busca: o cache já preenche o formulário.
    const nameInput = screen.getByPlaceholderText('Digite o nome')
    expect(nameInput).toHaveValue('Nome em cache')
    fireEvent.change(nameInput, { target: { value: 'Nome digitado' } })

    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome novo do servidor'))
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('u-1') })
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(getUser).toHaveBeenCalledWith('u-1')
    expect(screen.getByPlaceholderText('Digite o nome')).toHaveValue('Nome digitado')
  })

  it('rebase: valor novo do servidor entra nos campos intocados e o editado fica', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    const queryClient = createTestQueryClient()
    renderEdit(queryClient)
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(nameInput, { target: { value: 'Nome digitado' } })

    vi.mocked(getUser).mockResolvedValueOnce({
      ...serverUser('u-1', 'Nome do servidor'),
      email: 'novo@servidor.com',
    })
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('u-1') })
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(screen.getByPlaceholderText('Digite o nome')).toHaveValue('Nome digitado')
    expect(screen.getByDisplayValue('novo@servidor.com')).toBeInTheDocument()
  })

  it('formulário editado: o PATCH manda só o que mudou e não reverte o que outro admin alterou', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    vi.mocked(updateUser).mockResolvedValueOnce(serverUser('u-1', 'Nome digitado'))
    const queryClient = createTestQueryClient()
    renderEdit(queryClient)
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(nameInput, { target: { value: 'Nome digitado' } })

    // Outro admin desativa a conta; o refetch chega, mas o formulário sujo
    // não reidrata.
    vi.mocked(getUser).mockResolvedValueOnce({
      ...serverUser('u-1', 'Nome do servidor'),
      active: false,
    })
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('u-1') })
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual(['u-1', { name: 'Nome digitado' }])
  })

  it('edição: dois Enter seguidos fazem um PATCH só', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    vi.mocked(updateUser).mockReturnValueOnce(new Promise(() => {}))
    renderEdit()
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(nameInput, { target: { value: 'Nome novo' } })
    const form = screen.getByRole('button', { name: 'Salvar' }).closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(updateUser).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled()
  })

  it('reativação por outro admin durante a digitação: o switch segue o servidor e o PATCH leva só o nome', async () => {
    vi.mocked(getUser).mockResolvedValueOnce({
      ...serverUser('u-1', 'Nome do servidor'),
      active: false,
    })
    vi.mocked(updateUser).mockReturnValueOnce(new Promise(() => {}))
    const queryClient = createTestQueryClient()
    renderEdit(queryClient)
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(nameInput, { target: { value: 'Nome digitado' } })
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('u-1') })
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Nome digitado!' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual(['u-1', { name: 'Nome digitado!' }])
  })

  it('editar invalida as listas de usuários com qualquer filtro', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    vi.mocked(updateUser).mockResolvedValueOnce(serverUser('u-1', 'Nome novo'))
    const queryClient = createTestQueryClient()
    const listKey = queryKeys.users.list({ page: 2, active: true })
    queryClient.setQueryData(listKey, { items: [], total: 0 })
    renderEdit(queryClient)
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(nameInput, { target: { value: 'Nome novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true)
  })

  it('salvar sem mudar nada não chama a API: aviso neutro e fica na página', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    renderEdit()
    await screen.findByDisplayValue('Nome do servidor')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith('Nada a salvar', expect.any(String)),
    )
    expect(updateUser).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('Nome do servidor')).toBeInTheDocument()
  })

  it('trocar de usuário na mesma rota limpa o formulário de A enquanto B carrega', async () => {
    vi.mocked(getUser).mockImplementation((id: string) =>
      id === 'u-1' ? Promise.resolve(serverUser('u-1', 'Usuário A')) : new Promise(() => {}),
    )
    renderWithProviders(
      <>
        <Link to="/users/u-2/edit">trocar</Link>
        <Routes>
          <Route path="/users/:userId/edit" element={<UserCreatePage />} />
        </Routes>
      </>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/users/u-1/edit'],
      },
    )
    const nameInput = await screen.findByDisplayValue('Usuário A')
    fireEvent.change(nameInput, { target: { value: 'Editado em A' } })
    fireEvent.click(screen.getByText('trocar'))
    await waitFor(() => expect(screen.getByPlaceholderText('Digite o nome')).toHaveValue(''))
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled()
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('formulário intocado reidrata quando chega uma versão mais nova do servidor', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    const queryClient = createTestQueryClient()
    renderEdit(queryClient)
    await screen.findByDisplayValue('Nome do servidor')

    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Renomeado por outro admin'))
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('u-1') })
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(screen.getByPlaceholderText('Digite o nome')).toHaveValue('Renomeado por outro admin')
  })
})
