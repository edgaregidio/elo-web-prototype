import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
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
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { SessionGoneError } from '../lib/api/api-client'
import { SessionEndedError } from '../features/auth/password-rules'
import { notify } from '../components/@core/CustomToast'
import type { PermissionProfile } from '../features/profiles/types/profile.types'
import { LEAVE_CONFIRM_MESSAGE } from '../hooks/use-leave-guard'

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
  updateUser: vi.fn(),
  getUser: vi.fn(),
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
  queryClient.setQueryData(queryKeys.profiles.list(), [
    {
      id: 'role-operator',
      name: 'PARTNER_OPERATOR',
      label: 'Operador de Balcão',
      kind: 'partner',
      description: '',
      immutable: false,
    },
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

  // `POST /users` responde 409 quando o e-mail (o login, PP-250) já existe
  // (users.controller); o operador precisa saber que é ISSO, não "tente de novo".
  it('409 diz que o e-mail já está em uso', async () => {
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
    if (!queryClient.getQueryData(queryKeys.profiles.list())) {
      queryClient.setQueryData(queryKeys.profiles.list(), [
        {
          id: 'role-operator',
          name: 'PARTNER_OPERATOR',
          label: 'Operador de Balcão',
          kind: 'partner',
          description: '',
          immutable: false,
        },
      ])
    }
    return renderWithProviders(
      <Routes>
        <Route path="/usuarios" element={<div>Lista de usuários</div>} />
        <Route path="/usuarios/novo/*" element={<UserFormRoute />} />
        <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/usuarios/novo'],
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
      additionalPermissions: [],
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
      additionalPermissions: [],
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
        <Route path="/usuarios/novo/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          capabilities: withCapabilities(),
          establishmentId: null,
          establishment: undefined,
        }),
        initialEntries: ['/usuarios/novo'],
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
    queryClient.setQueryData(queryKeys.profiles.list(), [
      {
        id: 'role-parceiro',
        name: 'PARTNER_ADMIN',
        label: 'Parceiro',
        kind: 'partner',
        description: '',
        immutable: false,
      },
    ])
    renderWithProviders(
      <Routes>
        <Route path="/usuarios/novo/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageMasterData', 'canManageUsers'],
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/usuarios/novo'],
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

  it('nome vazio: não envia', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/usuarios/novo/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/usuarios/novo'],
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

  it('sem e-mail: não envia (PP-250: o e-mail é a credencial; nada de login derivado do nome)', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/usuarios/novo/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/usuarios/novo'],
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
    expect(notify.error).toHaveBeenCalledWith('Erro de validação', 'Revise os campos destacados.')
    expect(screen.getByLabelText('E-mail')).toHaveClass('border-red-300')
    expect(createUser).not.toHaveBeenCalled()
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
    if (!queryClient.getQueryData(queryKeys.profiles.list())) {
      queryClient.setQueryData(queryKeys.profiles.list(), [
        {
          id: 'role-operator',
          name: 'PARTNER_OPERATOR',
          label: 'Operador de Balcão',
          kind: 'partner',
          description: '',
          immutable: false,
        },
      ])
    }
    return renderWithProviders(
      <Routes>
        <Route path="/usuarios" element={<div>Lista de usuários</div>} />
        <Route path="/usuarios/novo/*" element={<UserFormRoute />} />
        <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/usuarios/novo'],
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
    // A guarda entra num efeito, depois do commit que mostra a senha: com a
    // máquina carregada o `waitFor` acima pode ver o campo antes dele.
    await waitFor(() => expect(cancelled()).toBe(true))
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
      additionalPermissions: [],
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
    fireEvent.change(screen.getByPlaceholderText('Digite o e-mail'), {
      target: { value: 'ana@gav.com.br' },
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
        expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ email: email.trim() })),
      )
      // PP-250: o `login` não vai mais — a API o copia do e-mail.
      expect(vi.mocked(createUser).mock.calls[0][0]).not.toHaveProperty('login')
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
        <Route path="/usuarios/novo/*" element={<UserFormRoute />} />
      </Routes>,
      { user: null, initialEntries: ['/usuarios/novo'], queryClient: queryClientWithRoles() },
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
      additionalPermissions: [],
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
      additionalPermissions: [],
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
      additionalPermissions: [],
      establishmentId: null,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    renderWithProviders(
      <Routes>
        <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/usuarios/u-9'],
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
      additionalPermissions: [],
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
        <Link to="/usuarios/u-2">trocar</Link>
        <Routes>
          <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
        </Routes>
      </>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/usuarios/u-1'],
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
    additionalPermissions: [],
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
        <Link to="/usuarios/u-2">trocar</Link>
        <Routes>
          <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
        </Routes>
      </>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/usuarios/u-1'],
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
        <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/usuarios/u-1'],
        queryClient,
      },
    )

  it('CRÍTICO: operador sem cadastros muda só o papel de um usuário do parceiro X — o PATCH não leva establishmentId', async () => {
    const roles = [
      {
        id: 'role-parceiro',
        name: 'PARTNER_ADMIN',
        label: 'Parceiro',
        kind: 'partner',
        description: '',
        immutable: false,
      },
      {
        id: 'role-parceiro-2',
        name: 'PARTNER_OPERATOR',
        label: 'Operador do parceiro',
        kind: 'partner',
        description: '',
        immutable: false,
      },
    ]
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.profiles.list(), roles)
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
        <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
      </Routes>,
      {
        // Operador central: sem cadastros e sem estabelecimento.
        user: paganaUser({ permissions: ['canManageUsers'], establishmentId: null }),
        initialEntries: ['/usuarios/u-1'],
        queryClient,
      },
    )
    await screen.findByDisplayValue('Usuário do X')
    fireEvent.click(screen.getByRole('link', { name: 'Permissões' }))
    await screen.findByRole('option', { name: 'Operador do parceiro' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Perfil' }), {
      target: { value: 'role-parceiro-2' },
    })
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

  it('edição: e-mail preenchido é editável (PP-250) e vai no PATCH só quando muda', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    vi.mocked(updateUser).mockReturnValueOnce(new Promise(() => {}))
    renderEdit()
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    const emailInput = screen.getByPlaceholderText('Digite o e-mail')
    expect(emailInput).not.toHaveAttribute('readonly')
    expect(emailInput).toBeEnabled()
    fireEvent.change(emailInput, { target: { value: ' outro@gav.com.br ' } })
    fireEvent.change(nameInput, { target: { value: 'Nome atualizado' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual([
      'u-1',
      { name: 'Nome atualizado', email: 'outro@gav.com.br' },
    ])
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

  // PP-504 (main, sync T27): a troca de perfil recusada porque deixaria uma
  // adicional ativa sem pré-requisito. O PATCH das duas abas é o mesmo
  // (`patchUser`), então o mapa de erro da UserPage tem de ter
  // `profileSwitchErrorMessages`.
  it('edição: 409 PERMISSION_REQUIRED_BY_GRANTED da troca de perfil lista as adicionais afetadas', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(serverUser('u-1', 'Nome do servidor'))
    vi.mocked(updateUser).mockRejectedValueOnce(
      new ApiError({
        message: 'x',
        status: 409,
        code: 'PERMISSION_REQUIRED_BY_GRANTED',
        responseBody: { code: 'PERMISSION_REQUIRED_BY_GRANTED', permissions: ['canIssueVouchers'] },
      }),
    )
    renderEdit()
    const nameInput = await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(nameInput, { target: { value: 'Nome novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao atualizar',
        expect.stringContaining('Emitir vouchers'),
      ),
    )
    expect(vi.mocked(notify.error).mock.calls[0][1]).not.toMatch(/Já existe outro/)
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
        <Link to="/usuarios/u-2">trocar</Link>
        <Routes>
          <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
        </Routes>
      </>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/usuarios/u-1'],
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

describe('UserCreatePage — edição da própria conta (PP-203)', () => {
  beforeEach(() => {
    // Os describes anteriores só fazem `clearAllMocks`, que não desfaz um
    // `mockImplementation`: aqui cada teste começa com os mocks crus.
    vi.mocked(getUser).mockReset()
    vi.mocked(updateUser).mockReset()
  })

  afterEach(() => {
    vi.clearAllMocks()
    // `clearAllMocks` não desfaz implementação nem fila de `...Once`: com a
    // ordem embaralhada, nada sobra para o próximo teste.
    vi.mocked(getUser).mockReset()
    vi.mocked(updateUser).mockReset()
    // O teste de troca de parceiro dá implementação a estes: não vaza.
    vi.mocked(getEstablishment).mockReset()
    vi.mocked(listEstablishments)
      .mockReset()
      .mockResolvedValue({ items: [], total: 0, limit: 0, offset: 0 } as never)
  })

  const me = (overrides: Record<string, unknown> = {}) => ({
    id: 'u-eu',
    login: 'eu@gav.com.br',
    name: 'Eu Mesmo',
    email: 'eu@gav.com.br',
    roleId: 'role-central',
    role: 'GAV CENTRAL',
    permissions: [],
    additionalPermissions: [],
    establishmentId: null,
    active: true,
    pagana: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  })

  const fakeLock = { session: { tokens: null, generation: 0, owner: null }, save() {}, clear() {} }

  /**
   * O `writeOwnAccount` do provider vira um `vi.fn` que roda a escrita com
   * uma trava falsa e devolve o desfecho escolhido (`sessionEnded`): o que se
   * testa aqui é a página em volta dele (o provider tem os próprios testes).
   */
  const ownWrite = (sessionEnded: boolean) =>
    vi.fn(
      async (
        write: (lock: typeof fakeLock) => Promise<unknown>,
        options: { deactivates: boolean },
      ) => {
        void options
        return { sessionEnded, result: await write(fakeLock) }
      },
    )

  /** Espera a página terminar o que faz com o desfecho do provider. */
  async function settled(writeOwnAccount: ReturnType<typeof vi.fn>) {
    await waitFor(() => expect(writeOwnAccount).toHaveBeenCalledTimes(1))
    await act(async () => {
      await Promise.allSettled([writeOwnAccount.mock.results[0].value])
    })
  }

  function renderEditSelf({
    writeOwnAccount = ownWrite(false),
    userId = 'u-eu',
    roles = [
      {
        id: 'role-central',
        name: 'GAV CENTRAL',
        label: 'GAV Central',
        kind: 'gav',
        description: '',
        immutable: false,
      },
    ],
  }: {
    writeOwnAccount?: ReturnType<typeof vi.fn>
    userId?: string
    roles?: PermissionProfile[]
  } = {}) {
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.profiles.list(), roles)
    renderWithProviders(
      <Routes>
        <Route path="/usuarios" element={<div>Lista de usuários</div>} />
        <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({ id: 'u-eu', permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: [`/usuarios/${userId}`],
        queryClient,
        auth: { writeOwnAccount: writeOwnAccount as never },
      },
    )
    return queryClient
  }

  const toggleOf = (label: string) =>
    screen.getByText(label).closest('div.rounded-3xl, div.rounded-xl')!.querySelector('button')!

  it('desativar a própria conta que o servidor encerrou: nada de aviso, navegação ou cache depois', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(me())
    vi.mocked(updateUser).mockResolvedValueOnce(me({ active: false }))
    const writeOwnAccount = ownWrite(true)
    const queryClient = renderEditSelf({ writeOwnAccount })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await settled(writeOwnAccount)
    expect(writeOwnAccount.mock.calls[0][1]).toEqual({ deactivates: true })
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual(['u-eu', { active: false }, fakeLock])
    // Nada que mandaria o token já revogado: nem invalidate nem a lista.
    expect(invalidate).not.toHaveBeenCalled()
    expect(screen.queryByText('Lista de usuários')).toBeNull()
    expect(notify.success).not.toHaveBeenCalled()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('mover a própria conta para outro parceiro passa pelo provider (PP-19: o perfil próprio fica travado)', async () => {
    vi.mocked(getEstablishment).mockResolvedValue({ id: 'est-x', name: 'Parceiro X' } as never)
    vi.mocked(listEstablishments).mockResolvedValue({
      items: [
        { id: 'est-x', name: 'Parceiro X' },
        { id: 'est-y', name: 'Parceiro Y' },
      ],
      total: 2,
      limit: 20,
      offset: 0,
    } as never)
    vi.mocked(getUser).mockResolvedValueOnce(
      me({
        roleId: 'role-parceiro',
        role: 'PARCEIRO',
        establishmentId: 'est-x',
        establishment: { id: 'est-x', name: 'Parceiro X' },
      }),
    )
    vi.mocked(updateUser).mockResolvedValueOnce(me())
    const writeOwnAccount = ownWrite(true)
    renderEditSelf({
      writeOwnAccount,
      roles: [
        {
          id: 'role-parceiro',
          name: 'PARCEIRO',
          label: 'Parceiro',
          kind: 'gav',
          description: '',
          immutable: false,
        },
      ],
    })
    await screen.findByDisplayValue('Eu Mesmo')

    const user = userEvent.setup()
    const partner = await screen.findByRole('combobox')
    await user.clear(partner)
    await user.type(partner, 'Parceiro')
    await user.click(await screen.findByRole('option', { name: /Parceiro Y/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await settled(writeOwnAccount)
    expect(writeOwnAccount.mock.calls[0][1]).toEqual({ deactivates: false })
    // O perfil da própria conta não vai (PP-19); o estabelecimento, sim.
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ establishmentId: 'est-y' })
    expect(screen.queryByText('Lista de usuários')).toBeNull()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('retirar o próprio pagana passa pelo provider', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(me())
    vi.mocked(updateUser).mockResolvedValueOnce(me({ pagana: false }))
    const writeOwnAccount = ownWrite(true)
    renderEditSelf({ writeOwnAccount })
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Conta Interna Pagana'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(writeOwnAccount).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ pagana: false })
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('sessão viva depois do PATCH da própria conta (sondagem 200): sucesso e volta à lista', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(me())
    vi.mocked(updateUser).mockResolvedValueOnce(me({ name: 'Eu Renomeado' }))
    const writeOwnAccount = ownWrite(false)
    renderEditSelf({ writeOwnAccount })
    fireEvent.change(await screen.findByDisplayValue('Eu Mesmo'), {
      target: { value: 'Eu Renomeado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Lista de usuários')).toBeInTheDocument()
    expect(writeOwnAccount).toHaveBeenCalledTimes(1)
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual([
      'u-eu',
      { name: 'Eu Renomeado' },
      fakeLock,
    ])
    expect(notify.success).toHaveBeenCalledWith('Usuário atualizado', expect.any(String))
  })

  it('id da própria conta com outra caixa na URL ainda é a própria conta', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(me({ id: 'U-EU' }))
    vi.mocked(updateUser).mockResolvedValueOnce(me({ active: false }))
    const writeOwnAccount = ownWrite(true)
    renderEditSelf({ writeOwnAccount, userId: 'U-EU' })
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(writeOwnAccount).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][0]).toBe('U-EU')
  })

  it('a sessão acabou durante o PATCH (SessionEndedError): nada de "Erro ao atualizar"', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(me())
    const writeOwnAccount = vi.fn(() => Promise.reject(new SessionEndedError()))
    renderEditSelf({ writeOwnAccount })
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    // A trava de envio solta (a chamada principal "falhou"): a página terminou.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled())
    expect(notify.error).not.toHaveBeenCalled()
    // Nem a releitura do usuário (resposta perdida + "Sair" também é isto).
    expect(getUser).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['rede/timeout', new ApiError({ message: 'Tempo limite da requisição excedido' })],
    ['503', new ApiError({ message: 'x', status: 503 })],
  ])(
    'PATCH da própria conta sem resposta (%s) e sessão de pé: "não foi possível confirmar"',
    async (_label, error) => {
      vi.mocked(getUser).mockResolvedValue(me())
      vi.mocked(updateUser).mockRejectedValueOnce(error)
      renderEditSelf()
      await screen.findByDisplayValue('Eu Mesmo')

      fireEvent.click(toggleOf('Status do Usuário'))
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Erro ao atualizar',
          'Não foi possível confirmar a alteração; confira o usuário.',
        ),
      )
      expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled()
    },
  )

  /** Uma resposta do `getUser` que o teste resolve quando quiser. */
  function deferredUser() {
    let resolve: (user: ReturnType<typeof me>) => void = () => {}
    const promise = new Promise<ReturnType<typeof me>>((settle) => {
      resolve = settle
    })
    return { promise, resolve }
  }

  it('resposta perdida, edição depois do aviso e releitura chegando depois: as edições ficam e o próximo Salvar manda a diferença certa', async () => {
    const refetch = deferredUser()
    vi.mocked(getUser)
      .mockResolvedValueOnce(me())
      .mockReturnValueOnce(refetch.promise as never)
    vi.mocked(updateUser)
      .mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
      .mockReturnValueOnce(new Promise(() => {}))
    renderEditSelf()
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao atualizar',
        'Não foi possível confirmar a alteração; confira o usuário.',
      ),
    )
    // Depois do aviso, o operador segue editando.
    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Nome novo' },
    })

    // A releitura chega: o servidor TINHA aplicado a desativação (e outra
    // aba mudou o e-mail — o sinal visível de que o rebase rodou).
    await act(async () => {
      refetch.resolve(me({ active: false, email: 'novo@gav.com.br' }))
      await refetch.promise
    })
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Digite o e-mail')).toHaveValue('novo@gav.com.br'),
    )
    expect(screen.getByPlaceholderText('Digite o nome')).toHaveValue('Nome novo')
    expect(screen.getByText('Inativo')).toBeInTheDocument()

    // A base acompanhou o servidor: só o nome vai.
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
    expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ name: 'Nome novo' })
  })

  it('campo intocado passa ao valor do servidor na releitura (a base acompanha)', async () => {
    const refetch = deferredUser()
    vi.mocked(getUser)
      .mockResolvedValueOnce(me())
      .mockReturnValueOnce(refetch.promise as never)
    vi.mocked(updateUser)
      .mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
      .mockReturnValueOnce(new Promise(() => {}))
    renderEditSelf()
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))

    // O servidor não aplicou a desativação, mas outra aba mudou o e-mail.
    await act(async () => {
      refetch.resolve(me({ email: 'novo@gav.com.br' }))
      await refetch.promise
    })
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Digite o e-mail')).toHaveValue('novo@gav.com.br'),
    )
    // A desativação editada fica, e vai de novo; o e-mail não (é a base).
    expect(screen.getByText('Inativo')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
    expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ active: false })
  })

  it('dois envios seguidos com resposta perdida e a primeira releitura cancelada: nada volta ao snapshot velho', async () => {
    const first = deferredUser()
    const second = deferredUser()
    vi.mocked(getUser)
      .mockResolvedValueOnce(me())
      .mockReturnValueOnce(first.promise as never)
      .mockReturnValueOnce(second.promise as never)
    vi.mocked(updateUser)
      .mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
      .mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
    const queryClient = renderEditSelf()
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled())

    fireEvent.change(screen.getByPlaceholderText('Digite o nome'), {
      target: { value: 'Nome digitado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    // O segundo envio leva o que ainda difere da base (nada foi relido).
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
    expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({
      name: 'Nome digitado',
      active: false,
    })
    // A segunda invalidação cancela a primeira releitura e começa outra.
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(3))

    // A releitura cancelada chega por último com o snapshot velho: é ignorada.
    await act(async () => {
      second.resolve(me({ active: false, email: 'novo@gav.com.br' }))
      await second.promise
    })
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Digite o e-mail')).toHaveValue('novo@gav.com.br'),
    )
    await act(async () => {
      first.resolve(me())
      await first.promise
    })
    // O snapshot velho não entrou: nem no cache (a gravação é síncrona ao
    // resolver) nem na tela.
    expect(queryClient.getQueryData(queryKeys.users.detail('u-eu'))).toMatchObject({
      email: 'novo@gav.com.br',
      active: false,
    })
    expect(screen.getByPlaceholderText('Digite o e-mail')).toHaveValue('novo@gav.com.br')
    expect(screen.getByPlaceholderText('Digite o nome')).toHaveValue('Nome digitado')
    expect(screen.getByText('Inativo')).toBeInTheDocument()
  })

  it('resposta perdida invalida também as listas de usuários, como no sucesso', async () => {
    vi.mocked(getUser)
      .mockResolvedValueOnce(me())
      .mockReturnValueOnce(new Promise(() => {}))
    vi.mocked(updateUser).mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
    const queryClient = renderEditSelf()
    const listKey = queryKeys.users.list({ page: 2, active: true })
    queryClient.setQueryData(listKey, { items: [], total: 0 })
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true))
    // E o detalhe é relido (a invalidação de sempre).
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
  })

  it('resposta perdida e a releitura pendurada (offline): o Salvar volta a ficar habilitado sem esperar por ela', async () => {
    vi.mocked(getUser)
      .mockResolvedValueOnce(me())
      .mockReturnValueOnce(new Promise(() => {}))
    vi.mocked(updateUser).mockRejectedValueOnce(new ApiError({ message: 'offline' }))
    renderEditSelf()
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled())
    expect(notify.error).toHaveBeenCalledWith(
      'Erro ao atualizar',
      'Não foi possível confirmar a alteração; confira o usuário.',
    )
  })

  it('resposta perdida e a releitura falha: as edições ficam na tela e o Salvar segue habilitado', async () => {
    vi.mocked(getUser)
      .mockResolvedValueOnce(me())
      .mockRejectedValueOnce(new ApiError({ message: 'offline' }))
    vi.mocked(updateUser).mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
    const queryClient = renderEditSelf()
    fireEvent.change(await screen.findByDisplayValue('Eu Mesmo'), {
      target: { value: 'Eu Editado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.users.detail('u-eu'))?.status).toBe('error'),
    )
    expect(screen.getByDisplayValue('Eu Editado')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled())
    expect(screen.queryByText('Não foi possível carregar o usuário.')).toBeNull()
  })

  it('GET antigo do detalhe que chega depois do PATCH (com o perfil trocado): não reverte o cache', async () => {
    vi.mocked(getEstablishment).mockResolvedValue({ id: 'est-x', name: 'Parceiro X' } as never)
    const outro = (overrides: Record<string, unknown> = {}) =>
      me({
        id: 'u-outro',
        name: 'Outro',
        roleId: 'role-parceiro',
        role: 'PARTNER_ADMIN',
        establishmentId: 'est-x',
        establishment: { id: 'est-x', name: 'Parceiro X' },
        pagana: false,
        ...overrides,
      })
    let releaseStaleGet!: () => void
    const staleGet = new Promise((resolve) => {
      releaseStaleGet = () => resolve(outro())
    })
    // Outro administrador mudou o nome; este salvamento muda o perfil.
    const saved = outro({ name: 'Outro Atualizado', roleId: 'role-parceiro-2' })
    vi.mocked(getUser)
      .mockResolvedValueOnce(outro())
      .mockReturnValueOnce(staleGet as never)
      .mockResolvedValue(saved)
    vi.mocked(updateUser).mockResolvedValueOnce(saved)
    const queryClient = renderEditSelf({
      userId: 'u-outro',
      roles: [
        {
          id: 'role-parceiro',
          name: 'PARTNER_ADMIN',
          label: 'Parceiro',
          kind: 'partner',
          description: '',
          immutable: false,
        },
        {
          id: 'role-parceiro-2',
          name: 'PARTNER_OPERATOR',
          label: 'Operador do parceiro',
          kind: 'partner',
          description: '',
          immutable: false,
        },
      ],
    })
    await screen.findByDisplayValue('Outro')
    void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('u-outro') })
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))

    // PP-287: o perfil tem aba e Salvar próprios (`handleSubmitPermissoes`).
    // PP-367 (main, sync T27): o perfil governa o usuário, então salvar o
    // perfil não deixa mais a página montada — ela sai para a lista.
    fireEvent.click(screen.getByRole('link', { name: 'Permissões' }))
    await screen.findByRole('option', { name: 'Operador do parceiro' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Perfil' }), {
      target: { value: 'role-parceiro-2' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    await screen.findByText('Lista de usuários')

    // A conta de ANTES do PATCH chega agora: descartada.
    releaseStaleGet()
    await act(async () => {
      await staleGet
    })
    expect(
      (queryClient.getQueryData(queryKeys.users.detail('u-outro')) as { name: string }).name,
    ).toBe('Outro Atualizado')
  })

  it('servidor normaliza o que foi enviado (caixa do e-mail e do nome) com a página montada: o formulário mostra o valor dele e o próximo salvar não reenvia', async () => {
    vi.mocked(getEstablishment).mockResolvedValue({ id: 'est-x', name: 'Parceiro X' } as never)
    const outro = (overrides: Record<string, unknown> = {}) =>
      me({
        id: 'u-outro',
        name: 'Outro',
        email: '',
        roleId: 'role-parceiro',
        role: 'PARTNER_ADMIN',
        establishmentId: 'est-x',
        establishment: { id: 'est-x', name: 'Parceiro X' },
        pagana: false,
        ...overrides,
      })
    // PP-287: o perfil é da aba Permissões — o PATCH da aba Dados não o leva,
    // e o servidor devolve o perfil de antes.
    const saved = outro({
      name: 'Outro Nome',
      email: 'novo@example.com',
    })
    vi.mocked(getUser).mockResolvedValueOnce(outro()).mockResolvedValue(saved)
    vi.mocked(updateUser).mockResolvedValueOnce(saved)
    renderEditSelf({
      userId: 'u-outro',
      roles: [
        {
          id: 'role-parceiro',
          name: 'PARTNER_ADMIN',
          label: 'Parceiro',
          kind: 'partner',
          description: '',
          immutable: false,
        },
        {
          id: 'role-parceiro-2',
          name: 'PARTNER_OPERATOR',
          label: 'Operador do parceiro',
          kind: 'partner',
          description: '',
          immutable: false,
        },
      ],
    })
    await screen.findByDisplayValue('Outro')
    // Um perfil trocado e NÃO salvo na aba Permissões deixa a página montada
    // depois do salvamento da aba Dados (aviso "Alteração de perfil não
    // salva", em vez de navegar). Voltar para Dados com ele pendente pede
    // confirmação — aceita aqui.
    fireEvent.click(screen.getByRole('link', { name: 'Permissões' }))
    await screen.findByRole('option', { name: 'Operador do parceiro' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Perfil' }), {
      target: { value: 'role-parceiro-2' },
    })
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    irParaAbaDados()
    confirmSpy.mockRestore()
    fireEvent.change(await screen.findByDisplayValue('Outro'), {
      target: { value: 'outro nome' },
    })
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'Novo@Example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({
      name: 'outro nome',
      email: 'Novo@Example.com',
    })
    await screen.findByDisplayValue('Outro Nome')
    expect(screen.getByDisplayValue('novo@example.com')).toBeInTheDocument()
    // O perfil local continua o editado, e o servidor não mudou o dele: sem
    // colisão (PP-240).
    expect(notify.warning).not.toHaveBeenCalledWith(
      'Dados alterados por outra pessoa',
      expect.anything(),
    )

    // Salvar de novo sem editar: nada da aba Dados a reenviar — só o aviso do
    // perfil ainda pendente na aba Permissões.
    vi.mocked(notify.warning).mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Alteração de perfil não salva',
        'Vá para a aba Permissões e clique em Salvar para aplicar a troca de perfil.',
      ),
    )
    expect(updateUser).toHaveBeenCalledTimes(1)
  })

  it('PATCH da própria conta recusado (400): erro de sempre e a trava solta', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(me())
    vi.mocked(updateUser).mockRejectedValueOnce(new ApiError({ message: 'x', status: 400 }))
    renderEditSelf()
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Erro ao atualizar', 'Revise os dados informados.'),
    )
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled()
  })

  it('desativar OUTRO usuário: a sessão de quem salva não está em jogo — PATCH direto', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(me({ id: 'u-outro', name: 'Outro' }))
    vi.mocked(updateUser).mockResolvedValueOnce(me({ id: 'u-outro', active: false }))
    const writeOwnAccount = ownWrite(false)
    renderEditSelf({ writeOwnAccount, userId: 'u-outro' })
    await screen.findByDisplayValue('Outro')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Lista de usuários')).toBeInTheDocument()
    expect(writeOwnAccount).not.toHaveBeenCalled()
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual(['u-outro', { active: false }])
  })

  it('PATCH de outro usuário que falha porque a sessão acabou (par já limpo): nada de "Erro ao atualizar"', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(me({ id: 'u-outro', name: 'Outro' }))
    vi.mocked(updateUser).mockRejectedValueOnce(new SessionGoneError())
    renderEditSelf({ userId: 'u-outro' })
    fireEvent.change(await screen.findByDisplayValue('Outro'), {
      target: { value: 'Outro Renomeado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled())
    expect(updateUser).toHaveBeenCalledTimes(1)
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('erro que não é resposta HTTP na própria conta: erro genérico de verdade, sem releitura', async () => {
    vi.mocked(getUser).mockResolvedValueOnce(me())
    vi.mocked(updateUser).mockRejectedValueOnce(new TypeError('bug no cliente'))
    renderEditSelf()
    await screen.findByDisplayValue('Eu Mesmo')

    fireEvent.click(toggleOf('Status do Usuário'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Erro ao atualizar', expect.any(String)),
    )
    expect(notify.error).not.toHaveBeenCalledWith(
      'Erro ao atualizar',
      'Não foi possível confirmar a alteração; confira o usuário.',
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled())
    expect(getUser).toHaveBeenCalledTimes(1)
  })
})

describe('UserCreatePage — e-mail validado (PP-248)', () => {
  afterEach(() => vi.clearAllMocks())

  const partnerUser = (overrides: Record<string, unknown> = {}) => ({
    id: 'u-7',
    login: 'op@parceiro.com.br',
    name: 'Operador',
    email: 'op@parceiro.com.br',
    roleId: 'role-operator',
    role: 'PARTNER_OPERATOR',
    permissions: [],
    additionalPermissions: [],
    establishmentId: 'est-1',
    establishment: { id: 'est-1', name: 'Parceiro 1' },
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  })

  function renderEdit() {
    renderWithProviders(
      <Routes>
        <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/usuarios/u-7'],
        queryClient: queryClientWithRoles(),
      },
    )
  }

  it('mostra "Não validado" ao lado do e-mail para o administrador', async () => {
    vi.mocked(getUser).mockResolvedValue(
      partnerUser({ emailVerified: false, emailVerifiedAt: null }),
    )
    renderEdit()
    expect(await screen.findByText('Não validado')).toBeInTheDocument()
    expect(screen.getByLabelText('E-mail')).toHaveValue('op@parceiro.com.br')
  })

  it('mostra "Validado" com o e-mail confirmado', async () => {
    vi.mocked(getUser).mockResolvedValue(
      partnerUser({ emailVerified: true, emailVerifiedAt: '2026-10-01T00:00:00.000Z' }),
    )
    renderEdit()
    expect(await screen.findByText('Validado')).toBeInTheDocument()
    expect(screen.queryByText('Não validado')).toBeNull()
  })
})

describe('UserCreatePage — e-mail é o login (PP-250)', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.mocked(updateUser).mockReset()
    vi.mocked(createUser).mockReset()
  })

  const partnerUser = (overrides: Record<string, unknown> = {}) => ({
    id: 'u-8',
    login: 'op@parceiro.com.br',
    name: 'Operador',
    email: 'op@parceiro.com.br',
    pendingEmail: null,
    roleId: 'role-operator',
    role: 'PARTNER_OPERATOR',
    permissions: [],
    additionalPermissions: [],
    establishmentId: 'est-1',
    establishment: { id: 'est-1', name: 'Parceiro 1' },
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  })

  function renderEdit() {
    renderWithProviders(
      <Routes>
        <Route path="/usuarios" element={<div>Lista de usuários</div>} />
        <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/usuarios/u-8'],
        queryClient: queryClientWithRoles(),
      },
    )
  }

  function renderNew() {
    renderWithProviders(
      <Routes>
        <Route path="/usuarios" element={<div>Lista de usuários</div>} />
        <Route path="/usuarios/novo/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
          capabilities: withCapabilities(),
        }),
        initialEntries: ['/usuarios/novo'],
        queryClient: queryClientWithRoles(),
      },
    )
  }

  const apiError = (op: 'user.create' | 'user.update', status: number, code: string) =>
    new ApiError({ op, status, code, userMessage: 'x', technicalMessage: 'x' })

  it('a tela não mostra mais o campo "Login"; o e-mail é o de entrar', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ login: 'login.antigo' }))
    renderEdit()
    expect(await screen.findByLabelText('E-mail')).toHaveValue('op@parceiro.com.br')
    expect(screen.queryByLabelText('Login')).toBeNull()
    expect(screen.queryByDisplayValue('login.antigo')).toBeNull()
    expect(screen.getByText(/É o e-mail de entrada do usuário/)).toBeInTheDocument()
  })

  it('mostra a troca pendente que vem do servidor, dizendo que o e-mail atual segue valendo', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ pendingEmail: 'novo@parceiro.com.br' }))
    renderEdit()
    const notice = await screen.findByTestId('pending-email-notice')
    expect(notice).toHaveTextContent('Aguardando confirmação: novo@parceiro.com.br')
    expect(notice).toHaveTextContent('o e-mail atual continua valendo para entrar')
    expect(screen.getByLabelText('E-mail')).toHaveValue('op@parceiro.com.br')
  })

  it('conta sem e-mail atual com um endereço pendente: o aviso não fala de "e-mail atual"', async () => {
    vi.mocked(getUser).mockResolvedValue(
      partnerUser({ email: null, pendingEmail: 'novo@parceiro.com.br' }),
    )
    renderEdit()
    const notice = await screen.findByTestId('pending-email-notice')
    expect(notice).toHaveTextContent('Aguardando confirmação: novo@parceiro.com.br')
    expect(notice).toHaveTextContent('a conta segue sem e-mail cadastrado')
    expect(notice).not.toHaveTextContent('e-mail atual')
  })

  it('"Cancelar troca" na edição de parceiro: manda `{ cancelPendingEmail: true, version }` e tira a pendência', async () => {
    vi.mocked(getUser).mockResolvedValue(
      partnerUser({ version: 2, pendingEmail: 'novo@parceiro.com.br' }),
    )
    vi.mocked(updateUser).mockResolvedValueOnce(
      partnerUser({ version: 3, pendingEmail: null }) as never,
    )
    renderEdit()
    const notice = await screen.findByTestId('pending-email-notice')
    fireEvent.click(within(notice).getByRole('button', { name: 'Cancelar troca' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancelar a troca de e-mail?' })
    expect(dialog).toHaveTextContent('novo@parceiro.com.br')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar troca' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual([
      'u-8',
      { cancelPendingEmail: true, version: 2 },
    ])
    await waitFor(() => expect(screen.queryByTestId('pending-email-notice')).toBeNull())
    expect(notify.success).toHaveBeenCalledWith(
      'Troca de e-mail cancelada',
      expect.stringContaining('novo@parceiro.com.br'),
    )
    expect(notify.warning).not.toHaveBeenCalled()
  })

  it('"Cancelar troca" não aparece numa conta sem e-mail atual', async () => {
    vi.mocked(getUser).mockResolvedValue(
      partnerUser({ email: null, pendingEmail: 'novo@parceiro.com.br' }),
    )
    renderEdit()
    const notice = await screen.findByTestId('pending-email-notice')
    expect(within(notice).queryByRole('button', { name: 'Cancelar troca' })).toBeNull()
  })

  it('trocar o e-mail manda só `email`, avisa do link e mostra a pendência', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser())
    vi.mocked(updateUser).mockResolvedValueOnce(
      partnerUser({ pendingEmail: 'novo@parceiro.com.br' }) as never,
    )
    renderEdit()
    fireEvent.change(await screen.findByLabelText('E-mail'), {
      target: { value: 'novo@parceiro.com.br' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual(['u-8', { email: 'novo@parceiro.com.br' }])
    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith(
        'Confirmação de e-mail enviada',
        'Enviamos um link para novo@parceiro.com.br. O e-mail atual continua valendo para entrar até o novo ser confirmado.',
      ),
    )
  })

  it('PP-250: mudança só de caixa com troca já pendente — grava direto, sem "link enviado"', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ pendingEmail: 'novo@parceiro.com.br' }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      partnerUser({ email: 'OP@parceiro.com.br', pendingEmail: 'novo@parceiro.com.br' }) as never,
    )
    renderEdit()
    await screen.findByTestId('pending-email-notice')
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'OP@parceiro.com.br' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual(['u-8', { email: 'OP@parceiro.com.br' }])
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Usuário atualizado', expect.any(String)),
    )
    expect(notify.info).not.toHaveBeenCalledWith('Confirmação de e-mail enviada', expect.anything())
  })

  it('PP-419: conta sem e-mail — ajuda própria; o e-mail cadastrado vale na hora, sem "troca pendente"', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ email: null }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      partnerUser({ email: 'novo@parceiro.com.br', emailVerified: false }) as never,
    )
    renderEdit()
    expect(
      await screen.findByText(
        'O e-mail passa a valer na hora. Se a validação de e-mail estiver ativa, enviaremos um link para validá-lo.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/só passa a valer depois de confirmado/)).toBeNull()
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'novo@parceiro.com.br' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual(['u-8', { email: 'novo@parceiro.com.br' }])
    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith(
        'E-mail cadastrado',
        'novo@parceiro.com.br já é o e-mail de entrada. Se a validação de e-mail estiver ativa, enviamos um link para validá-lo.',
      ),
    )
    expect(notify.info).not.toHaveBeenCalledWith('Confirmação de e-mail enviada', expect.anything())
  })

  it('PP-419: mudança só de caixa numa conta com e-mail — só "Usuário atualizado", sem link', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser())
    vi.mocked(updateUser).mockResolvedValueOnce(
      partnerUser({ email: 'OP@parceiro.com.br' }) as never,
    )
    renderEdit()
    fireEvent.change(await screen.findByLabelText('E-mail'), {
      target: { value: 'OP@parceiro.com.br' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Usuário atualizado', expect.any(String)),
    )
    expect(notify.info).not.toHaveBeenCalled()
  })

  it('PP-250: mudança só de caixa numa conta ativa, ainda não validada e sem troca pendente — link novo para a grafia nova', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ emailVerified: false }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      partnerUser({ email: 'OP@parceiro.com.br', emailVerified: false }) as never,
    )
    renderEdit()
    fireEvent.change(await screen.findByLabelText('E-mail'), {
      target: { value: 'OP@parceiro.com.br' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith(
        'E-mail atualizado',
        'Se a validação de e-mail estiver ativa, enviamos um link de validação para OP@parceiro.com.br; o link anterior deixou de valer.',
      ),
    )
    expect(notify.success).toHaveBeenCalledWith('Usuário atualizado', expect.any(String))
  })

  it('PP-250: mudança só de caixa numa conta inativa ainda não validada — o link sai na reativação', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ emailVerified: false, active: false }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      partnerUser({ email: 'OP@parceiro.com.br', emailVerified: false, active: false }) as never,
    )
    renderEdit()
    fireEvent.change(await screen.findByLabelText('E-mail'), {
      target: { value: 'OP@parceiro.com.br' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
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

  it('PP-250: mudança só de caixa numa conta já validada — só "Usuário atualizado"', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ emailVerified: true }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      partnerUser({ email: 'OP@parceiro.com.br', emailVerified: true }) as never,
    )
    renderEdit()
    fireEvent.change(await screen.findByLabelText('E-mail'), {
      target: { value: 'OP@parceiro.com.br' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Usuário atualizado', expect.any(String)),
    )
    expect(notify.info).not.toHaveBeenCalled()
  })

  it('PP-419: conta inativa sem e-mail — a ajuda e o aviso não prometem link: ele sai na reativação', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ email: null, active: false }))
    vi.mocked(updateUser).mockResolvedValueOnce(
      partnerUser({ email: 'novo@parceiro.com.br', emailVerified: false, active: false }) as never,
    )
    renderEdit()
    expect(
      await screen.findByText(
        'O e-mail passa a valer na hora. Se a validação de e-mail estiver ativa, o link de validação será enviado quando a conta for reativada.',
      ),
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'novo@parceiro.com.br' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith(
        'E-mail cadastrado',
        'novo@parceiro.com.br já é o e-mail de entrada. Se a validação de e-mail estiver ativa, o link de validação será enviado quando a conta for reativada.',
      ),
    )
  })

  it('PP-419: API que omite o `email` — campo desligado, sem a ajuda de cadastro', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ email: undefined }))
    renderEdit()
    await waitFor(() => expect(screen.getByLabelText('E-mail')).toBeDisabled())
    expect(await screen.findByText(/só passa a valer depois de confirmado/)).toBeInTheDocument()
    expect(screen.queryByText(/O e-mail passa a valer na hora/)).toBeNull()
  })

  it('não deixa apagar o e-mail de uma conta que tem um', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser())
    renderEdit()
    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(notify.error).toHaveBeenCalledWith('Erro de validação', 'Informe um e-mail válido.')
    expect(updateUser).not.toHaveBeenCalled()
  })

  it.each([['ana@gav.c'], ['ana@gav.com.']])(
    'e-mail legado fora da regra local (%s) não trava a edição de nome e telefone',
    async (legacy) => {
      vi.mocked(getUser).mockResolvedValue(
        partnerUser({ email: legacy, login: legacy, name: 'Ana', phone: null }),
      )
      vi.mocked(updateUser).mockReturnValueOnce(new Promise(() => {}))
      renderEdit()
      expect(await screen.findByLabelText('E-mail')).toHaveValue(legacy)
      expect(screen.getByLabelText('E-mail').closest('form')).toHaveAttribute('novalidate')
      fireEvent.change(screen.getByDisplayValue('Ana'), { target: { value: 'Ana Souza' } })
      fireEvent.change(screen.getByLabelText('Telefone'), {
        target: { value: '+55 11 98888-7777' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
      expect(vi.mocked(updateUser).mock.calls[0]).toEqual([
        'u-8',
        { name: 'Ana Souza', phone: '+55 11 98888-7777' },
      ])
      expect(notify.error).not.toHaveBeenCalled()
      expect(screen.getByLabelText('E-mail')).not.toHaveAttribute('aria-invalid', 'true')
    },
  )

  it('o campo "E-mail" é texto (sem punycode do Chrome), com teclado de e-mail', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser())
    renderEdit()
    const field = await screen.findByLabelText('E-mail')
    expect(field).toHaveAttribute('type', 'text')
    expect(field).toHaveAttribute('inputmode', 'email')
  })

  it('e-mail legado só com a caixa corrigida (Ana@Gav.c → ana@gav.c): vai no PATCH, sem travar no formato', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ email: 'Ana@Gav.c', login: 'Ana@Gav.c' }))
    vi.mocked(updateUser).mockReturnValueOnce(new Promise(() => {}))
    renderEdit()
    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: 'ana@gav.c' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toMatchObject({ email: 'ana@gav.c' })
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('e-mail legado editado para outro endereço inválido: o formato volta a valer', async () => {
    vi.mocked(getUser).mockResolvedValue(partnerUser({ email: 'ana@gav.c', login: 'ana@gav.c' }))
    renderEdit()
    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: 'ana@gav.d' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(notify.error).toHaveBeenCalledWith('Erro de validação', 'Informe um e-mail válido.')
    expect(updateUser).not.toHaveBeenCalled()
  })

  it.each([
    ['EMAIL_TAKEN', 409, 'Este e-mail já está em uso por outra conta.', true],
    [
      'EMAIL_CHANGE_UNAVAILABLE',
      409,
      'A troca de e-mail não está disponível neste ambiente, porque a confirmação por e-mail está desligada. Nada foi alterado.',
      false,
    ],
  ] as const)('edição: %s explica o motivo', async (code, status, message, onField) => {
    vi.mocked(getUser).mockResolvedValue(partnerUser())
    vi.mocked(updateUser).mockRejectedValueOnce(apiError('user.update', status, code))
    renderEdit()
    fireEvent.change(await screen.findByLabelText('E-mail'), {
      target: { value: 'novo@parceiro.com.br' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Erro ao atualizar', message))
    if (onField) {
      expect(screen.getByRole('alert')).toHaveTextContent(message)
      expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true')
    } else {
      expect(screen.queryByRole('alert')).toBeNull()
    }
  })

  it.each([
    ['EMAIL_TAKEN', 409, 'Este e-mail já está em uso por outra conta.'],
    [
      'LOGIN_EMAIL_MISMATCH',
      400,
      'O login da conta é o próprio e-mail: os dois precisam ser o mesmo endereço.',
    ],
  ] as const)('criação: %s aparece no campo e no toast', async (code, status, message) => {
    vi.mocked(createUser).mockRejectedValueOnce(apiError('user.create', status, code))
    renderNew()
    await preencherECriar()
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Erro ao criar', message))
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    // Editar o campo tira o aviso.
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'outra@gav.com.br' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('criação manda `email` e nunca `login`', async () => {
    vi.mocked(createUser).mockReturnValueOnce(new Promise(() => {}))
    renderNew()
    await preencherECriar()
    const body = vi.mocked(createUser).mock.calls[0][0]
    expect(body.email).toBe('ana@gav.com.br')
    expect(body).not.toHaveProperty('login')
  })
})

describe('UserCreatePage — concorrência otimista (PP-240)', () => {
  afterEach(() => vi.clearAllMocks())

  const serverUser = (overrides: Record<string, unknown> = {}) =>
    ({
      id: 'u-1',
      login: 'u-1@gav.com.br',
      name: 'Nome do servidor',
      email: 'u-1@gav.com.br',
      roleId: 'role-central',
      role: 'GAV CENTRAL',
      permissions: [],
      additionalPermissions: [],
      establishmentId: null,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      ...overrides,
    }) as never

  const renderEdit = (queryClient = createTestQueryClient()) =>
    renderWithProviders(
      <Routes>
        <Route path="/usuarios/:userId/*" element={<UserFormRoute />} />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canManageMasterData', 'canManageUsers'] }),
        initialEntries: ['/usuarios/u-1'],
        queryClient,
      },
    )
  const versionConflict = () =>
    new ApiError({ message: 'conflito de versão', status: 409, code: 'USER_VERSION_CONFLICT' })

  it('o PATCH leva a `version` lida no GET, junto só do campo alterado', async () => {
    vi.mocked(getUser).mockResolvedValue(serverUser({ version: 3 }))
    vi.mocked(updateUser).mockResolvedValue(serverUser({ version: 4, name: 'Nome novo' }))
    renderEdit()
    fireEvent.change(await screen.findByDisplayValue('Nome do servidor'), {
      target: { value: 'Nome novo' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ name: 'Nome novo', version: 3 })
  })

  it('nada alterado: não sai PATCH só com a `version`', async () => {
    vi.mocked(getUser).mockResolvedValue(serverUser({ version: 3 }))
    renderEdit()
    await screen.findByDisplayValue('Nome do servidor')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith('Nada a salvar', expect.any(String)),
    )
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('depois de um 409, relê a conta, mantém o digitado e o próximo "Salvar" leva a versão nova', async () => {
    let reads = 0
    vi.mocked(getUser).mockImplementation(async () => {
      reads += 1
      return reads === 1
        ? serverUser({ version: 3 })
        : serverUser({ version: 4, phone: '11999990000' })
    })
    vi.mocked(updateUser)
      .mockRejectedValueOnce(versionConflict())
      .mockResolvedValueOnce(serverUser({ version: 5, name: 'Nome novo' }))
    renderEdit()
    fireEvent.change(await screen.findByDisplayValue('Nome do servidor'), {
      target: { value: 'Nome novo' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toMatchObject({ version: 3 })
    expect(notify.error).toHaveBeenCalledWith(
      'Erro ao atualizar',
      expect.stringContaining('alterado por outra pessoa'),
    )
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
    expect(screen.getByPlaceholderText('Digite o nome')).toHaveValue('Nome novo')

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
    expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ name: 'Nome novo', version: 4 })
  })

  it('PP-250: outro admin pediu OUTRA troca de e-mail enquanto este editava o e-mail — colisão, a versão não avança', async () => {
    // A resposta da troca de B não muda o `email`, só o `pendingEmail` e a versão.
    let reads = 0
    vi.mocked(getUser).mockImplementation(async () => {
      reads += 1
      return reads === 1
        ? serverUser({ version: 3 })
        : serverUser({ version: 4, pendingEmail: 'x@gav.com.br' })
    })
    vi.mocked(updateUser).mockRejectedValueOnce(versionConflict())
    renderEdit()
    await screen.findByDisplayValue('Nome do servidor')
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'y@gav.com.br' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Dados alterados por outra pessoa',
        expect.any(String),
      ),
    )
    expect(screen.getByLabelText('E-mail')).toHaveValue('y@gav.com.br')

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2))
    // Versão antiga: a API recusa em vez de trocar o pedido de B pelo deste.
    expect(vi.mocked(updateUser).mock.calls[1][1]).toEqual({ email: 'y@gav.com.br', version: 3 })
  })

  it('colisão: o servidor mudou o MESMO campo editado aqui — avisa e não avança a versão', async () => {
    const queryClient = createTestQueryClient()
    vi.mocked(getUser).mockResolvedValue(serverUser({ version: 3 }))
    vi.mocked(updateUser).mockReturnValue(new Promise(() => {}))
    renderEdit(queryClient)
    fireEvent.change(await screen.findByDisplayValue('Nome do servidor'), {
      target: { value: 'Nome daqui' },
    })

    vi.mocked(getUser).mockResolvedValue(serverUser({ version: 4, name: 'Nome de lá' }))
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('u-1') })
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(notify.warning).toHaveBeenCalledWith(
      'Dados alterados por outra pessoa',
      expect.any(String),
    )
    expect(screen.getByPlaceholderText('Digite o nome')).toHaveValue('Nome daqui')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateUser).mock.calls[0][1]).toEqual({ name: 'Nome daqui', version: 3 })
  })
})
