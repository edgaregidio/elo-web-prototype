import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { Link, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import {
  createTestQueryClient,
  paganaUser,
  renderWithProviders,
  withCapabilities,
} from '../test/renderWithProviders'
import { queryKeys } from '../lib/query/query-keys'
import { UserPage as UserCreatePage } from './user/UserPage'
import { UserFormRoute } from '../routes'
import {
  createUser,
  generateCandidatePassword,
  getUser,
  updateUser,
} from '../features/users/api/users-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'
import { LEAVE_CONFIRM_MESSAGE } from '../hooks/use-leave-guard'

vi.mock('../features/roles/api/roles-api', () => ({
  listRoles: vi.fn(() =>
    Promise.resolve([
      { id: 'role-operator', name: 'PARTNER_OPERATOR', label: 'Operador de Balcão' },
      { id: 'role-central', name: 'GAV_CENTRAL', label: 'GAV Central' },
    ]),
  ),
}))

vi.mock('../features/users/api/users-api', () => ({
  createUser: vi.fn(),
  updateUser: vi.fn(),
  getUser: vi.fn(),
  grantUserProfile: vi.fn(),
  requirePasswordChange: vi.fn(),
  issueTemporaryPassword: vi.fn(),
  generateCandidatePassword: vi.fn(),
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

// Perfis já no cache: o card aparece no primeiro render, sem depender de uma
// volta pelo agendador do React Query (que, com a CPU disputada por outros
// workers, estourava o `findByText` padrão de 1 s).
function queryClientWithRoles() {
  const queryClient = createTestQueryClient()
  queryClient.setQueryData(queryKeys.roles.list(), [
    { id: 'role-operator', name: 'PARTNER_OPERATOR', label: 'Operador de Balcão' },
  ])
  return queryClient
}

async function preencherECriarSemEsperar() {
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
        permissions: ['canManageUsers'],
        establishmentId: 'est-1',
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
    const appAccessSwitch = screen.getByRole('switch', { name: 'Acesso ao aplicativo' })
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

describe('UserCreatePage — senha temporária na criação (PP-204)', () => {
  afterEach(() => {
    vi.clearAllMocks()
    // `clearAllMocks` não esvazia a fila de `mockResolvedValueOnce`/
    // `mockRejectedValueOnce`: com o campo de senha fora desta aba (Tarefa 5),
    // vários testes de senha/perfil falham ANTES de consumir o mock que
    // prepararam, e esse valor vazaria para o teste seguinte sem este reset.
    vi.mocked(createUser).mockReset()
    vi.mocked(updateUser).mockReset()
    vi.mocked(getUser).mockReset()
    vi.mocked(generateCandidatePassword).mockReset()
  })

  function renderCreate(queryClient = createTestQueryClient()) {
    // Ver o comentário igual na outra `renderCreate` (describe "proteções da
    // senha" abaixo): sem a aba "Perfil de Acesso" (Tarefa 6), nada na tela
    // sinaliza que `listRoles` já resolveu — semeando o cache aqui o
    // primeiro render já nasce com o perfil escolhido.
    if (!queryClient.getQueryData(queryKeys.roles.list())) {
      queryClient.setQueryData(queryKeys.roles.list(), [
        { id: 'role-operator', name: 'PARTNER_OPERATOR', label: 'Operador de Balcão' },
      ])
    }
    return renderWithProviders(
      <Routes>
        <Route path="/users" element={<div>Lista de usuários</div>} />
        <Route path="/users/create/*" element={<UserFormRoute />} />
        <Route path="/users/:userId/edit/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/users/create'],
        queryClient,
      },
    )
  }

  it('o switch começa desmarcado e a senha some por padrão', async () => {
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()

    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).not.toBeChecked()
    expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveAttribute('type', 'password')
  })

  it('"Gerar senha" preenche o campo, marca o switch sozinho e revela a senha', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValue({ password: 'Xk9-gerada-Pw2' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()

    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))

    await waitFor(() =>
      expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('Xk9-gerada-Pw2'),
    )
    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeChecked()
    expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveAttribute('type', 'text')
  })

  it('o switch fica destravado: marcar sozinho não impede desmarcar depois', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValue({ password: 'Xk9-gerada-Pw2' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()

    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeChecked(),
    )

    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).not.toBeChecked()
  })

  it('o botão de olho alterna a visibilidade da senha', async () => {
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()

    const input = screen.getByPlaceholderText('Mínimo 8 caracteres')
    expect(input).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    expect(input).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    expect(input).toHaveAttribute('type', 'password')
  })

  it('sem marcar o switch, cria sem temporaryPassword e vai para a lista', async () => {
    vi.mocked(createUser).mockResolvedValue({
      id: 'u-plain',
      login: 'ana@gav.com.br',
      name: 'Ana Operadora',
      email: 'ana@gav.com.br',
      roleId: 'role-operator',
      role: 'GAV CENTRAL',
      permissions: [],
      establishmentId: null,
      active: true,
      mustChangePassword: false,
      temporaryPasswordExpiresAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    renderCreate()
    await preencherECriar()

    expect(createUser).toHaveBeenCalledWith(
      expect.not.objectContaining({ temporaryPassword: expect.anything() }),
    )
    expect(await screen.findByText('Lista de usuários')).toBeInTheDocument()
  })

  it('marcando o switch, cria com temporaryPassword: true e vai para a tela de edição mostrando o selo', async () => {
    const created = {
      id: 'u-temp',
      login: 'ana@gav.com.br',
      name: 'Ana Operadora',
      email: 'ana@gav.com.br',
      roleId: 'role-operator',
      role: 'GAV CENTRAL',
      permissions: [],
      establishmentId: null,
      active: true,
      mustChangePassword: true,
      temporaryPasswordExpiresAt: '2026-01-01T02:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    vi.mocked(createUser).mockResolvedValue(created)
    vi.mocked(getUser).mockResolvedValue(created)
    renderCreate()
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
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ temporaryPassword: true })),
    )
    // Depois de criar, a navegação troca de contexto (edição de `u-temp`) e
    // a página nasce de novo na aba "Dados do usuário" — o selo é do bloco
    // de senha (`UserPasswordActions`), que agora mora na aba "Senha".
    await screen.findByRole('link', { name: 'Senha' })
    irParaAbaSenha()
    expect(await screen.findByText('Troca de senha pendente')).toBeInTheDocument()
    // Sem seed de `users.detail`: a página do usuário faz o GET normal.
    expect(getUser).toHaveBeenCalledWith('u-temp')
  })

  it('operador central (sem cadastros, sem parceiro): cria com establishmentId null, o escopo dele', async () => {
    vi.mocked(createUser).mockResolvedValueOnce({ id: 'u-novo' } as never)
    renderWithProviders(
      <Routes>
        <Route path="/users/create/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          capabilities: withCapabilities(),
          establishmentId: null,
          establishment: undefined,
        }),
        initialEntries: ['/users/create'],
        queryClient: queryClientWithRoles(),
      },
    )
    await preencherECriarSemEsperar()
    await waitFor(() =>
      expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ establishmentId: null })),
    )
  })

  it('criação com papel de parceiro e Parceiro vazio: não envia', async () => {
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.roles.list(), [
      { id: 'role-parceiro', name: 'PARTNER_ADMIN', label: 'Parceiro' },
    ])
    renderWithProviders(
      <Routes>
        <Route path="/users/create/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageMasterData', 'canManageUsers'],
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/users/create'],
        queryClient,
      },
    )
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'senha-forte-123' },
    })
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(notify.error).toHaveBeenCalledWith('Erro de validação', 'Revise os campos destacados.')
    expect(createUser).not.toHaveBeenCalled()
  })

  it('nome vazio: não envia (nada de login derivado vazio)', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/users/create/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/users/create'],
        queryClient: queryClientWithRoles(),
      },
    )
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), { target: { value: '   ' } })
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'senha-forte-123' },
    })
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(notify.error).toHaveBeenCalledWith('Erro de validação', 'Revise os campos destacados.')
    expect(createUser).not.toHaveBeenCalled()
  })

  it('login derivado do nome usa o nome aparado', async () => {
    vi.mocked(createUser).mockResolvedValueOnce({ id: 'u-novo' } as never)
    renderWithProviders(
      <Routes>
        <Route path="/users/create/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/users/create'],
        queryClient: queryClientWithRoles(),
      },
    )
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: '  Ana Operadora  ' },
    })
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'senha-forte-123' },
    })
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ login: 'ana.operadora' })),
    )
  })
})

describe('UserCreatePage — proteções da senha na criação (PP-204)', () => {
  afterEach(() => {
    vi.clearAllMocks()
    // `clearAllMocks` não esvazia a fila de `mockResolvedValueOnce`/
    // `mockRejectedValueOnce`: com o campo de senha fora desta aba (Tarefa 5),
    // vários testes de senha/perfil falham ANTES de consumir o mock que
    // prepararam, e esse valor vazaria para o teste seguinte sem este reset.
    vi.mocked(createUser).mockReset()
    vi.mocked(updateUser).mockReset()
    vi.mocked(getUser).mockReset()
    vi.mocked(generateCandidatePassword).mockReset()
  })

  function renderCreate(queryClient = createTestQueryClient()) {
    // Sem a aba "Perfil de Acesso" ainda (Tarefa 6), não há mais nenhum
    // sinal visível de que `listRoles` (mock assíncrono) resolveu — e sem
    // isso `form.roleId` fica vazio até o próximo tick, travando o Salvar
    // ("Selecione um perfil de acesso") num teste que nem fala de perfil.
    // Semeando o cache aqui o primeiro render já nasce com o perfil
    // escolhido, sem depender de nenhum `await` extra.
    if (!queryClient.getQueryData(queryKeys.roles.list())) {
      queryClient.setQueryData(queryKeys.roles.list(), [
        { id: 'role-operator', name: 'PARTNER_OPERATOR', label: 'Operador de Balcão' },
      ])
    }
    return renderWithProviders(
      <Routes>
        <Route path="/users" element={<div>Lista de usuários</div>} />
        <Route path="/users/create/*" element={<UserFormRoute />} />
        <Route path="/users/:userId/edit/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/users/create'],
        queryClient,
      },
    )
  }

  const deferred = <T,>() => {
    let resolve: (value: T) => void = () => {}
    const promise = new Promise<T>((r) => {
      resolve = r
    })
    return { promise, resolve }
  }

  it('campo de senha é de senha nova: sem autopreenchimento do operador nem corretor', async () => {
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    const input = screen.getByLabelText('Senha de Acesso')
    expect(input).toHaveAttribute('autocomplete', 'new-password')
    expect(input).toHaveAttribute('spellcheck', 'false')
    expect(input).toHaveAttribute('autocapitalize', 'off')
  })

  it('senha vazia ao salvar pinta a moldura do campo de vermelho', async () => {
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    expect(screen.getByLabelText('Senha de Acesso').parentElement!).toHaveClass('border-border')
    // O botão Salvar só existe na aba "Dados do usuário"; `submitAttempted`
    // é da casca (context), então volta a valer ao reabrir a aba Senha.
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    irParaAbaSenha()
    const frame = screen.getByLabelText('Senha de Acesso').parentElement!
    expect(frame).toHaveClass('border-red-300')
    expect(frame).not.toHaveClass('border-border')
  })

  it('campo de senha travado enquanto gera: nada digitado é atropelado pela resposta', async () => {
    const call = deferred<{ password: string }>()
    vi.mocked(generateCandidatePassword).mockReturnValueOnce(call.promise)
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toBeDisabled()
    await act(async () => {
      call.resolve({ password: 'Xk9-gerada-Pw2' })
      await call.promise
    })
    expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toBeEnabled()
    expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('Xk9-gerada-Pw2')
  })

  it('dois cliques seguidos em "Gerar senha" fazem uma geração só', async () => {
    vi.mocked(generateCandidatePassword).mockClear()
    vi.mocked(generateCandidatePassword).mockReturnValue(new Promise(() => {}))
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    const button = screen.getByRole('button', { name: /gerar senha/i })
    fireEvent.click(button)
    fireEvent.click(button)
    expect(generateCandidatePassword).toHaveBeenCalledTimes(1)
  })

  it('mínimo da temporária em code points: 11 emojis não bastam', async () => {
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
      target: { value: 'ana@gav.com.br' },
    })
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: '😀'.repeat(11) },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(notify.error).toHaveBeenCalledWith(
      'Senha inválida',
      'Senha temporária precisa ter pelo menos 12 caracteres. Use "Gerar senha" para uma.',
    )
    expect(createUser).not.toHaveBeenCalled()
  })

  it('"Gerar senha" com uma senha já digitada antes do clique a substitui', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValueOnce({ password: 'Xk9-gerada-Pw2' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'digitada-antes' },
    })
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('Xk9-gerada-Pw2'),
    )
  })

  it('gerar de novo volta ao padrão: a nova senha gerada é temporária', async () => {
    vi.mocked(generateCandidatePassword)
      .mockResolvedValueOnce({ password: 'primeira-gerada' })
      .mockResolvedValueOnce({ password: 'segunda-gerada' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeChecked(),
    )
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('segunda-gerada'),
    )
    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeChecked()
  })

  it('"Gerar" marca "temporária" e revela; editar a senha depois não muda nenhum dos dois', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValueOnce({ password: 'Xk9-gerada-Pw2' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    const input = screen.getByPlaceholderText('Mínimo 8 caracteres')
    await waitFor(() => expect(input).toHaveValue('Xk9-gerada-Pw2'))
    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeChecked()
    expect(input).toHaveAttribute('type', 'text')
    fireEvent.change(input, { target: { value: 'outra-senha-digitada' } })
    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeChecked()
    expect(input).toHaveAttribute('type', 'text')
  })

  it('senha gerada não salva: fechar a aba pede confirmação', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValueOnce({ password: 'Xk9-gerada-Pw2' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    const cancelled = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(cancelled()).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('Xk9-gerada-Pw2'),
    )
    expect(cancelled()).toBe(true)
  })

  // Revisão final (PP-287): a Tarefa 9 passou a disparar o MESMO `confirm`
  // ao trocar de aba com Dados/Permissões não salvos — mas sair de verdade
  // (Voltar, menu) com uma senha gerada ainda não copiada continua sendo
  // sobre a senha, não sobre "dados da aba". `useLeaveGuard` escolhe o texto
  // pelo ramo de `shouldBlockTo` (ver `UserPage.tsx`); este teste trava esse
  // texto para o ramo "sai de verdade".
  it('senha gerada não salva: Voltar pede confirmação com o texto da senha, não o de dados não salvos', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValueOnce({ password: 'Xk9-gerada-Pw2' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('Xk9-gerada-Pw2'),
    )
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para usuários' }))
    expect(confirmSpy).toHaveBeenCalledWith(LEAVE_CONFIRM_MESSAGE)
    confirmSpy.mockRestore()
  })

  it('a senha vai literal no POST, igual à que foi validada e copiada', async () => {
    vi.mocked(createUser).mockReturnValueOnce(new Promise(() => {}))
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
      target: { value: 'ana@gav.com.br' },
    })
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'senha  com\tespaços no meio' },
    })
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(createUser).toHaveBeenCalledWith(
        expect.objectContaining({ password: 'senha  com\tespaços no meio' }),
      ),
    )
  })

  it('a senha do POST de criação não fica na mutation cache depois de um erro', async () => {
    vi.mocked(createUser).mockRejectedValueOnce(new ApiError({ message: 'x', status: 409 }))
    const queryClient = createTestQueryClient()
    renderCreate(queryClient)
    await preencherECriar()
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    await waitFor(
      () => {
        const states = queryClient
          .getMutationCache()
          .getAll()
          .map((m) => m.state)
        expect(JSON.stringify(states)).not.toContain('senha-forte-123')
      },
      { timeout: 3000 },
    )
  })

  it('"Gerar senha" de novo substitui a senha gerada antes', async () => {
    vi.mocked(generateCandidatePassword)
      .mockResolvedValueOnce({ password: 'primeira-gerada' })
      .mockResolvedValueOnce({ password: 'segunda-gerada' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    const button = screen.getByRole('button', { name: /gerar senha/i })
    fireEvent.click(button)
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('primeira-gerada'),
    )
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('segunda-gerada'),
    )
  })

  it('a senha gerada não fica na mutation cache do React Query', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValueOnce({ password: 'Xk9-gerada-Pw2' })
    const queryClient = createTestQueryClient()
    renderCreate(queryClient)
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('Xk9-gerada-Pw2'),
    )
    await waitFor(
      () => {
        const states = queryClient
          .getMutationCache()
          .getAll()
          .map((m) => m.state)
        expect(JSON.stringify(states)).not.toContain('Xk9-gerada-Pw2')
      },
      { timeout: 3000 },
    )
  })

  it('a senha do POST de criação não fica na mutation cache depois do sucesso', async () => {
    vi.mocked(createUser).mockResolvedValue({
      id: 'u-plain',
      login: 'ana@gav.com.br',
      name: 'Ana Operadora',
      email: 'ana@gav.com.br',
      roleId: 'role-operator',
      role: 'GAV CENTRAL',
      permissions: [],
      establishmentId: null,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    const queryClient = createTestQueryClient()
    renderCreate(queryClient)
    await preencherECriar()
    await screen.findByText('Lista de usuários')
    await waitFor(
      () => {
        const states = queryClient
          .getMutationCache()
          .getAll()
          .map((m) => m.state)
        expect(JSON.stringify(states)).not.toContain('senha-forte-123')
      },
      { timeout: 3000 },
    )
  })

  it('"Gerar senha" fica desabilitado enquanto a criação está em voo', async () => {
    vi.mocked(createUser).mockReturnValueOnce(new Promise(() => {}))
    renderCreate()
    await preencherECriar()
    irParaAbaSenha()
    expect(screen.getByRole('button', { name: /gerar senha/i })).toBeDisabled()
  })

  it.each([['          '], [' senha-forte-123'], ['senha-forte-123\t']])(
    'senha com espaço nas pontas (%j) é recusada: vai literal, sem aparar',
    async (password) => {
      renderCreate()
      await screen.findByPlaceholderText('Digite o nome')
      fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
        target: { value: 'Ana Operadora' },
      })
      fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
        target: { value: 'ana@gav.com.br' },
      })
      irParaAbaSenha()
      fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
        target: { value: password },
      })
      irParaAbaDados()
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      expect(notify.error).toHaveBeenCalledWith(
        'Senha inválida',
        'A senha não pode começar nem terminar com espaço.',
      )
      expect(createUser).not.toHaveBeenCalled()
    },
  )

  it('temporária com menos de 12 caracteres é recusada antes de enviar', async () => {
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
      target: { value: 'ana@gav.com.br' },
    })
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'onze-chars!' },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(notify.error).toHaveBeenCalledWith(
      'Senha inválida',
      'Senha temporária precisa ter pelo menos 12 caracteres. Use "Gerar senha" para uma.',
    )
    expect(createUser).not.toHaveBeenCalled()
  })

  it('400 TEMPORARY_PASSWORD_TOO_SHORT da API tem mensagem própria', async () => {
    vi.mocked(createUser).mockRejectedValueOnce(
      new ApiError({ message: 'x', status: 400, code: 'TEMPORARY_PASSWORD_TOO_SHORT' }),
    )
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
      target: { value: 'ana@gav.com.br' },
    })
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'doze-chars-ok' },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao criar',
        'A senha temporária é curta demais para este ambiente. Use "Gerar senha".',
      ),
    )
    // Sem o mínimo do servidor (o gerador não o informou), nenhum número.
    expect(notify.error).not.toHaveBeenCalledWith('Erro ao criar', expect.stringMatching(/\d/))
  })

  it('400 TEMPORARY_PASSWORD_TOO_SHORT com mensagem do servidor em inglês: mostra a frase em português, com o mínimo do gerador', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValueOnce({
      password: 'Xk9-gerada-Pw2-longa',
      minLength: 16,
    })
    vi.mocked(createUser).mockRejectedValueOnce(
      new ApiError({
        message: 'x',
        status: 400,
        code: 'TEMPORARY_PASSWORD_TOO_SHORT',
        responseBody: {
          code: 'TEMPORARY_PASSWORD_TOO_SHORT',
          message: 'Temporary password must be at least 16 characters',
        },
      }),
    )
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue(
        'Xk9-gerada-Pw2-longa',
      ),
    )
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao criar',
        'Senha temporária precisa ter pelo menos 16 caracteres. Use "Gerar senha" para uma.',
      ),
    )
    expect(notify.error).not.toHaveBeenCalledWith(
      'Erro ao criar',
      expect.stringMatching(/Temporary/),
    )
  })

  it('400 sem `code` na criação pede para revisar os dados, sem culpar perfil ou parceiro', async () => {
    vi.mocked(createUser).mockRejectedValueOnce(new ApiError({ message: 'x', status: 400 }))
    renderCreate()
    await preencherECriar()
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Erro ao criar', 'Revise os dados informados.'),
    )
  })

  it.each([['ana@gav.c'], ['ana@gav.123'], ['ana@gav'], ['ana@gav.1a'], ['ana@gav.c_m']])(
    'e-mail sem TLD válido (%j) é recusado na criação',
    async (email) => {
      renderCreate()
      await screen.findByPlaceholderText('Digite o nome')
      fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
        target: { value: 'Ana Operadora' },
      })
      fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
        target: { value: email },
      })
      irParaAbaSenha()
      fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
        target: { value: 'senha-forte-123' },
      })
      irParaAbaDados()
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      expect(notify.error).toHaveBeenCalledWith('Erro de validação', 'Revise os campos destacados.')
      expect(createUser).not.toHaveBeenCalled()
    },
  )

  it.each([['ana@gav.xn--p1ai'], ['ana@gav.co1'], ['  ana@gav.com.br  ']])(
    'e-mail %j é aceito (punycode, dígito no TLD, espaços nas pontas aparados)',
    async (email) => {
      vi.mocked(createUser).mockReturnValueOnce(new Promise(() => {}))
      renderCreate()
      await screen.findByPlaceholderText('Digite o nome')
      fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
        target: { value: 'Ana Operadora' },
      })
      fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
        target: { value: email },
      })
      irParaAbaSenha()
      fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
        target: { value: 'senha-forte-123' },
      })
      irParaAbaDados()
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      await waitFor(() =>
        expect(createUser).toHaveBeenCalledWith(
          expect.objectContaining({ email: email.trim(), login: email.trim() }),
        ),
      )
    },
  )

  it('envio com a geração em voo não sai (a senha do campo ainda vai mudar)', async () => {
    vi.mocked(generateCandidatePassword).mockReturnValueOnce(new Promise(() => {}))
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'senha-forte-123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    irParaAbaDados()
    // Enter direto no formulário, sem passar pelo botão desabilitado.
    fireEvent.submit(screen.getByRole('button', { name: 'Salvar' }).closest('form')!)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(createUser).not.toHaveBeenCalled()
  })

  it('switch "temporária" travado enquanto a senha é gerada', async () => {
    let resolve!: (value: { password: string }) => void
    vi.mocked(generateCandidatePassword).mockReturnValueOnce(
      new Promise((r) => {
        resolve = r
      }),
    )
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeDisabled(),
    )
    await act(async () => resolve({ password: 'Xk9-gerada-Pw2' }))
    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeEnabled()
    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeChecked()
  })

  it('senha digitada com "temporária" marcada: fechar a aba pede confirmação', async () => {
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    const cancelled = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    // Marcada com o campo vazio: não há senha a perder.
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    expect(cancelled()).toBe(false)
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'senha-digitada-123' },
    })
    expect(cancelled()).toBe(false)
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    expect(cancelled()).toBe(true)
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    expect(cancelled()).toBe(false)
  })

  it('criação: falha no cache depois do POST aceito não vira erro — avisa o sucesso e navega', async () => {
    vi.mocked(createUser).mockResolvedValueOnce({ id: 'u-novo' } as never)
    const queryClient = createTestQueryClient()
    vi.spyOn(queryClient, 'invalidateQueries').mockRejectedValueOnce(new Error('falha no cache'))
    renderCreate(queryClient)
    await preencherECriar()
    expect(await screen.findByText('Lista de usuários')).toBeInTheDocument()
    expect(notify.success).toHaveBeenCalledWith('Usuário criado', expect.any(String))
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('operador sem cadastros com o perfil ainda não carregado: Salvar travado, nada de escopo null', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/users/create/*" element={<UserFormRoute />} />
      </Routes>,
      { user: null, initialEntries: ['/users/create'], queryClient: queryClientWithRoles() },
    )
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    irParaAbaSenha()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'senha-forte-123' },
    })
    irParaAbaDados()
    const salvar = screen.getByRole('button', { name: 'Salvar' })
    expect(salvar).toBeDisabled()
    fireEvent.submit(salvar.closest('form')!)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(createUser).not.toHaveBeenCalled()
  })

  it('criar invalida as listas de usuários com qualquer filtro', async () => {
    vi.mocked(createUser).mockResolvedValue({
      id: 'u-plain',
      login: 'ana@gav.com.br',
      name: 'Ana Operadora',
      email: 'ana@gav.com.br',
      roleId: 'role-operator',
      role: 'GAV CENTRAL',
      permissions: [],
      establishmentId: null,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    const queryClient = createTestQueryClient()
    const listKey = queryKeys.users.list({ page: 1, search: 'ana' })
    queryClient.setQueryData(listKey, { items: [], total: 0 })
    renderCreate(queryClient)
    await preencherECriar()
    await screen.findByText('Lista de usuários')
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true)
  })

  it('resposta do gerador sem senha vira erro, não campo vazio', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValueOnce({ password: '' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Erro ao gerar senha', expect.any(String)),
    )
    expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).not.toBeChecked()
  })

  it('resposta do gerador com espaço nas pontas não preenche; o mínimo da temporária fica com o servidor', async () => {
    vi.mocked(generateCandidatePassword)
      .mockResolvedValueOnce({ password: ' com-espaco ' })
      .mockResolvedValueOnce({ password: 'curta-123' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao gerar senha',
        'O gerador devolveu uma senha inválida.',
      ),
    )
    expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('curta-123'),
    )
  })

  it('esconder a senha gerada não a esquece: o aviso de copiar continua', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValueOnce({ password: 'Xk9-gerada-Pw2' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    const input = screen.getByPlaceholderText('Mínimo 8 caracteres')
    await waitFor(() => expect(input).toHaveValue('Xk9-gerada-Pw2'))
    expect(input).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    expect(input).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    expect(screen.getByText(/ela não é mostrada de novo/)).toBeInTheDocument()
  })

  it('tamanho como o validator.js: seletores de variação (U+FE0F) não contam', async () => {
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Ana Operadora' },
    })
    fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
      target: { value: 'ana@gav.com.br' },
    })
    irParaAbaSenha()
    // 7 corações "❤️" = 14 code points, mas 7 para a API: abaixo do mínimo de 8.
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: '\u2764\uFE0F'.repeat(7) },
    })
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(notify.error).toHaveBeenCalledWith(
      'Senha inválida',
      'Informe uma senha válida com no mínimo 8 caracteres.',
    )
    expect(createUser).not.toHaveBeenCalled()
  })

  it('senha gerada sem "temporária" também lembra de copiar antes de salvar', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValueOnce({ password: 'Xk9-gerada-Pw2' })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Marcar como senha temporária' })).toBeChecked(),
    )
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    expect(screen.getByText(/ela não é mostrada de novo/)).toBeInTheDocument()
  })

  it('/create → /createuser remonta a página: a geração em voo da rota anterior é descartada', async () => {
    let resolve: (value: { password: string }) => void = () => {}
    vi.mocked(generateCandidatePassword).mockReturnValueOnce(
      new Promise((r) => {
        resolve = r
      }),
    )
    renderWithProviders(
      <>
        <Link to="/createuser">outra criação</Link>
        <Routes>
          <Route path="/create/*" element={<UserFormRoute />} />
          <Route path="/createuser/*" element={<UserFormRoute />} />
        </Routes>
      </>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/create'],
      },
    )
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    fireEvent.click(screen.getByText('outra criação'))
    await act(async () => {
      resolve({ password: 'Xk9-gerada-Pw2' })
    })
    // A nova página (contexto novo, `UserFormRoute` remonta) nasce de novo
    // na aba "Dados do usuário" — a senha vazia é da aba "Senha" dela.
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    expect(screen.getByPlaceholderText('Mínimo 8 caracteres')).toHaveValue('')
  })

  it('Salvar fica desabilitado enquanto a senha é gerada', async () => {
    vi.mocked(generateCandidatePassword).mockReturnValueOnce(new Promise(() => {}))
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    irParaAbaDados()
    expect(await screen.findByRole('button', { name: 'Salvar' })).toBeDisabled()
  })

  it('dois envios no mesmo tick criam um usuário só', async () => {
    vi.mocked(createUser).mockReturnValue(new Promise(() => {}))
    renderCreate()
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
    const form = screen.getByRole('button', { name: 'Salvar' }).closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    await waitFor(() => expect(createUser).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(createUser).toHaveBeenCalledTimes(1)
  })

  it('segundo Enter durante o invalidate da lista (POST já respondido) não cria de novo', async () => {
    vi.mocked(createUser).mockResolvedValue({ id: 'u-1', login: 'ana@gav.com.br' } as never)
    const queryClient = createTestQueryClient()
    let releaseInvalidate: () => void = () => {}
    const invalidate = vi
      .spyOn(queryClient, 'invalidateQueries')
      .mockImplementation(() => new Promise<void>((resolve) => (releaseInvalidate = resolve)))
    renderCreate(queryClient)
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
    const form = screen.getByRole('button', { name: 'Salvar' }).closest('form')!
    fireEvent.submit(form)
    await waitFor(() => expect(invalidate).toHaveBeenCalled())
    fireEvent.submit(form)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(createUser).toHaveBeenCalledTimes(1)
    await act(async () => releaseInvalidate())
    expect(await screen.findByText('Lista de usuários')).toBeInTheDocument()
  })

  it('o mínimo da temporária vem do gerador quando ele informa', async () => {
    vi.mocked(generateCandidatePassword).mockResolvedValueOnce({
      password: 'Xk9-gerada-Pw2-16',
      minLength: 16,
    })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    fireEvent.click(screen.getByRole('button', { name: /gerar senha/i }))
    expect(await screen.findByText(/precisa de pelo menos 16/)).toBeInTheDocument()
  })

  it('pediu temporária mas a resposta veio sem validade (só mustChangePassword): avisa o operador', async () => {
    vi.mocked(createUser).mockResolvedValue({
      id: 'u-x',
      login: 'ana@gav.com.br',
      name: 'Ana Operadora',
      email: 'ana@gav.com.br',
      roleId: 'role-operator',
      role: 'GAV CENTRAL',
      permissions: [],
      establishmentId: null,
      active: true,
      // Só a troca exigida, sem validade: não é senha temporária.
      mustChangePassword: true,
      temporaryPasswordExpiresAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    vi.mocked(getUser).mockReturnValue(new Promise(() => {}))
    renderCreate()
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
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    irParaAbaDados()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('Senha não ficou temporária', expect.any(String)),
    )
  })

  it('"Copiar" copia a senha do campo e avisa; com "temporária" marcada, lembra de copiar antes de salvar', async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(() => Promise.resolve()) },
    })
    onTestFinished(() => {
      if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard)
      else Reflect.deleteProperty(navigator, 'clipboard')
    })
    renderCreate()
    await screen.findByPlaceholderText('Digite o nome')
    irParaAbaSenha()
    expect(screen.queryByRole('button', { name: 'Copiar' })).toBeNull()
    fireEvent.change(screen.getByPlaceholderText('Mínimo 8 caracteres'), {
      target: { value: 'senha-forte-123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('senha-forte-123'),
    )
    expect(notify.success).toHaveBeenCalledWith('Senha copiada', expect.any(String))

    expect(screen.queryByText(/ela não é mostrada de novo/)).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'Marcar como senha temporária' }))
    expect(screen.getByText(/ela não é mostrada de novo/)).toBeInTheDocument()
  })
})

describe('UserCreatePage — senha e acesso (PP-46)', () => {
  afterEach(() => {
    vi.clearAllMocks()
    // `clearAllMocks` não esvazia a fila de `mockResolvedValueOnce`/
    // `mockRejectedValueOnce`: com o campo de senha fora desta aba (Tarefa 5),
    // vários testes de senha/perfil falham ANTES de consumir o mock que
    // prepararam, e esse valor vazaria para o teste seguinte sem este reset.
    vi.mocked(createUser).mockReset()
    vi.mocked(updateUser).mockReset()
    vi.mocked(getUser).mockReset()
    vi.mocked(generateCandidatePassword).mockReset()
  })

  it('em edição mostra o bloco a quem tem canManageUsers; na criação, não', async () => {
    vi.mocked(getUser).mockResolvedValue({
      id: 'u-9',
      login: 'op@gav.com.br',
      name: 'Op',
      email: null,
      roleId: 'role-operator',
      role: 'GAV CENTRAL',
      permissions: [],
      establishmentId: null,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    renderWithProviders(
      <Routes>
        <Route path="/users/:userId/edit/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/users/u-9/edit'],
      },
    )
    // O bloco "Senha e acesso" (`UserPasswordActions`) mora na aba Senha.
    fireEvent.click(await screen.findByRole('link', { name: 'Senha' }))
    expect(await screen.findByText('Senha e acesso')).toBeInTheDocument()
  })

  it('trocar de usuário na mesma rota remonta o bloco: o modal aberto para um não aparece no outro', async () => {
    const userOf = (id: string) => ({
      id,
      login: `${id}@gav.com.br`,
      name: id === 'u-1' ? 'Primeiro' : 'Segundo',
      email: null,
      roleId: 'role-operator',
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
          <Route path="/users/:userId/edit/*" element={<UserFormRoute />} />
        </Routes>
      </>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/users/u-1/edit'],
        queryClient,
      },
    )
    fireEvent.click(await screen.findByRole('link', { name: 'Senha' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Gerar senha temporária (2 h)' }))
    expect(screen.getByRole('dialog', { name: 'Gerar senha temporária' })).toBeInTheDocument()

    fireEvent.click(screen.getByText('trocar'))
    expect(await screen.findByDisplayValue('Segundo')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('UserCreatePage — hidratação do formulário (PP-46)', () => {
  afterEach(() => {
    vi.clearAllMocks()
    // `clearAllMocks` não esvazia a fila de `mockResolvedValueOnce`/
    // `mockRejectedValueOnce`: com o campo de senha fora desta aba (Tarefa 5),
    // vários testes de senha/perfil falham ANTES de consumir o mock que
    // prepararam, e esse valor vazaria para o teste seguinte sem este reset.
    vi.mocked(createUser).mockReset()
    vi.mocked(updateUser).mockReset()
    vi.mocked(getUser).mockReset()
    vi.mocked(generateCandidatePassword).mockReset()
  })

  const serverUser = (id: string, name: string) => ({
    id,
    login: `${id}@gav.com.br`,
    name,
    email: `${id}@gav.com.br`,
    roleId: 'role-operator',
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
          <Route path="/users/:userId/edit/*" element={<UserFormRoute />} />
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
        <Route path="/users/:userId/edit/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/users/u-1/edit'],
        queryClient,
      },
    )

  it('CRÍTICO: operador sem cadastros muda só o papel de um usuário do parceiro X — o PATCH não leva establishmentId', async () => {
    const roles = [
      { id: 'role-parceiro', name: 'PARTNER_ADMIN', label: 'Parceiro' },
      { id: 'role-parceiro-2', name: 'PARTNER_OPERATOR', label: 'Operador do parceiro' },
    ]
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.roles.list(), roles)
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
        <Route path="/users/:userId/edit/*" element={<UserFormRoute />} />
      </Routes>,
      {
        // Operador central: sem cadastros e sem estabelecimento.
        user: paganaUser({ permissions: ['canManageUsers'], establishmentId: null }),
        initialEntries: ['/users/u-1/edit'],
        queryClient,
      },
    )
    await screen.findByDisplayValue('Usuário do X')
    fireEvent.click(screen.getByRole('link', { name: 'Permissões' }))
    fireEvent.click(await screen.findByText('Operador do parceiro'))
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

  it('edição: apagar o nome não bloqueia — o PATCH leva name: null e o servidor valida', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    vi.mocked(updateUser).mockReturnValueOnce(new Promise(() => {}))
    renderEdit()
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(nameInput, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual(['u-1', { name: null }])
    expect(notify.error).not.toHaveBeenCalledWith('Erro de validação', expect.any(String))
  })

  it('edição: e-mail preenchido permanece somente leitura e não entra no PATCH', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    vi.mocked(updateUser).mockReturnValueOnce(new Promise(() => {}))
    renderEdit()
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    const emailInput = screen.getByPlaceholderText('Digite o e-mail')
    expect(emailInput).toHaveAttribute('readonly')
    fireEvent.change(emailInput, { target: { value: 'outro@gav.com.br' } })
    fireEvent.change(nameInput, { target: { value: 'Nome atualizado' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual(['u-1', { name: 'Nome atualizado' }])
  })

  it('edição: falha no cache depois do PATCH aceito não vira erro — avisa o sucesso e navega', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    vi.mocked(updateUser).mockResolvedValueOnce(serverUser('u-1', 'Nome novo'))
    const queryClient = createTestQueryClient()
    vi.spyOn(queryClient, 'invalidateQueries').mockRejectedValueOnce(new Error('falha no cache'))
    renderEdit(queryClient)
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(nameInput, { target: { value: 'Nome novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Usuário atualizado', expect.any(String)),
    )
    // Navegou para a lista (fora destas rotas de teste): a página saiu.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull())
    expect(updateUser).toHaveBeenCalledTimes(1)
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('edição: 400 sem `code` pede para revisar os dados', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    vi.mocked(updateUser).mockRejectedValueOnce(new ApiError({ message: 'x', status: 400 }))
    renderEdit()
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(nameInput, { target: { value: 'Nome novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Erro ao atualizar', 'Revise os dados informados.'),
    )
    // A chamada principal falhou: a trava solta e dá para tentar de novo.
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled()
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
    // O PATCH vai direto (sem `useMutation`): nada fica na mutation cache.
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0)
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
          <Route path="/users/:userId/edit/*" element={<UserFormRoute />} />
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
    expect(await screen.findByRole('status')).toHaveTextContent('Carregando usuário')
    expect(screen.queryByPlaceholderText('Digite o nome')).not.toBeInTheDocument()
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

  it('Tarefa 9: trocar de aba com Dados alterado e não salvo pede confirmação', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    renderEdit()
    await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Novo Nome' },
    })

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(screen.getByRole('link', { name: 'Senha' }))
    expect(confirmSpy).toHaveBeenCalled()
    // Revisão final (PP-287): este `confirm` é sobre DADOS não salvos, não
    // sobre uma senha ainda não copiada — não pode usar o mesmo texto do
    // outro motivo de bloqueio (`LEAVE_CONFIRM_MESSAGE`).
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringMatching(/alterações não salvas/i))
    expect(confirmSpy.mock.calls[0][0]).not.toBe(LEAVE_CONFIRM_MESSAGE)
    // `confirm` devolveu `false`: a navegação foi bloqueada, ainda na aba Dados.
    expect(screen.getByPlaceholderText('Digite o nome')).toHaveValue('Novo Nome')
    confirmSpy.mockRestore()
  })

  it('Tarefa 9: trocar de aba com Dados intocado não pede confirmação', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    renderEdit()
    await screen.findByDisplayValue('Nome do servidor')

    const confirmSpy = vi.spyOn(window, 'confirm')
    fireEvent.click(screen.getByRole('link', { name: 'Senha' }))
    expect(confirmSpy).not.toHaveBeenCalled()
    confirmSpy.mockRestore()
  })
})
