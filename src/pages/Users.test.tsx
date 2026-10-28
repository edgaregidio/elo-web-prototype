import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithLocation, renderWithProviders } from '../test/renderWithProviders'
import { Users } from './Users'
import { listUsers } from '../features/users/api/users-api'
import { listProfiles } from '../features/profiles/api/profiles-api'
import type { User } from '../features/users/types/user.types'
import { useListPreferences } from '../hooks/use-list-preferences'

vi.mock('../features/users/api/users-api', () => ({ listUsers: vi.fn() }))
vi.mock('../features/profiles/api/profiles-api', () => ({ listProfiles: vi.fn() }))
vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0 })),
  getEstablishment: vi.fn(),
}))

// Mesma razão dos outros `pages/*.test.tsx` (PP-469, Task 8): mocka o hook
// inteiro (default 'table') pra ter um ponto único de onde forçar 'cards'.
vi.mock('../hooks/use-list-preferences', () => ({
  useListPreferences: vi.fn(() => ({
    columnOrder: undefined,
    hiddenColumns: [],
    viewMode: 'table',
    setPreference: vi.fn(),
    resetToDefault: vi.fn(),
    isLoading: false,
  })),
}))

function aUser(overrides: Partial<User>): User {
  return {
    id: 'u-1',
    login: 'maria',
    name: 'Maria Souza',
    email: 'maria@pagana.com.br',
    roleId: 'r-1',
    role: 'r-1',
    permissions: [],
    additionalPermissions: [],
    establishmentId: null,
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function renderUsers() {
  return renderWithProviders(<Users />, { user: paganaUser(), initialEntries: ['/usuarios'] })
}

describe('Users', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  function mockList(items: User[]) {
    vi.mocked(listUsers).mockResolvedValue({ items, total: items.length, limit: 50, offset: 0 })
    vi.mocked(listProfiles).mockResolvedValue([
      { id: 'r-1', name: 'admin', label: 'Administrador' },
    ] as Awaited<ReturnType<typeof listProfiles>>)
  }

  it('lista os usuários com o rótulo do perfil, o parceiro e o status', async () => {
    mockList([
      aUser({}),
      aUser({
        id: 'u-2',
        name: null,
        login: 'joao',
        email: null,
        active: false,
        establishment: { id: 'e-1', name: 'LUGANO' },
      }),
    ])

    renderUsers()

    expect(await screen.findByText('Maria Souza')).toBeInTheDocument()
    expect(screen.getByText('maria@pagana.com.br')).toBeInTheDocument()
    expect(screen.getAllByText('Administrador').length).toBeGreaterThan(0)
    // Sem nome e sem e-mail: o rótulo cai no login, mas a linha do e-mail diz
    // que não há e-mail (PP-250); o parceiro vem embutido na linha.
    expect(screen.getAllByText('joao')).toHaveLength(1)
    expect(screen.getByText('Sem e-mail cadastrado')).toBeInTheDocument()
    expect(screen.getByText('LUGANO')).toBeInTheDocument()
    expect(screen.getByText('Ativo')).toBeInTheDocument()
    expect(screen.getByText('Inativo')).toBeInTheDocument()
  })

  it('por padrão pede só os ativos; "Todos" tira o filtro de status da consulta', async () => {
    mockList([aUser({})])
    renderUsers()

    await waitFor(() => expect(listUsers).toHaveBeenCalled())
    expect(vi.mocked(listUsers).mock.calls[0][0]).toMatchObject({ active: 'true' })

    fireEvent.click(screen.getByRole('button', { name: 'Todos' }))

    await waitFor(() => {
      const last = vi.mocked(listUsers).mock.calls.at(-1)?.[0] ?? {}
      expect(last).not.toHaveProperty('active')
    })
  })

  it('"Editar Usuário" abre /usuarios/:id e "Novo usuário" abre /usuarios/novo', async () => {
    mockList([aUser({ id: 'u-9' })])
    const { location } = renderWithLocation(<Users />, {
      user: paganaUser(),
      initialEntries: ['/usuarios'],
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Editar Usuário' }))
    expect(location().pathname).toBe('/usuarios/u-9')

    fireEvent.click(screen.getByRole('button', { name: /Novo usuário parceiro/ }))
    expect(location().pathname).toBe('/usuarios/novo')
  })

  it('lista vazia mostra a mensagem; erro mostra "Tentar novamente"', async () => {
    mockList([])
    const { unmount } = renderUsers()
    expect(await screen.findByText('Nenhum usuário encontrado.')).toBeInTheDocument()
    unmount()

    // `mockRejectedValueOnce`, não `mockRejectedValue` (PP-109 review):
    // `afterEach` zera só as CHAMADAS (`vi.clearAllMocks()`), nunca a
    // implementação — um `mockRejectedValue` permanente aqui vazaria para
    // qualquer `it` futuro deste arquivo que não chame `mockList` de novo.
    vi.mocked(listUsers).mockRejectedValueOnce(new Error('falhou'))
    renderUsers()
    expect(await screen.findByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
  })

  it('PP-250: rótulo e segunda linha vêm do e-mail; o login não aparece', async () => {
    mockList([
      aUser({ id: 'u-1', name: 'Ana', login: 'ana@gav.com.br', email: 'ana@gav.com.br' }),
      // Sem nome: o rótulo é o e-mail, nunca o `login` (obsoleto).
      aUser({ id: 'u-2', name: null, login: 'login.copia', email: 'beto@gav.com.br' }),
      // Conta legada sem e-mail: dito com todas as letras.
      aUser({ id: 'u-3', name: 'Legado', login: 'operador.legado', email: null }),
    ])
    renderUsers()

    expect(await screen.findByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('ana@gav.com.br')).toBeInTheDocument()
    // Sem nome: o e-mail no lugar do nome (e de novo na linha do e-mail).
    expect(screen.getAllByText('beto@gav.com.br')).toHaveLength(2)
    expect(screen.queryByText('login.copia')).toBeNull()
    expect(screen.getByText('Sem e-mail cadastrado')).toBeInTheDocument()
    expect(screen.queryByText('operador.legado')).toBeNull()
  })

  // PP-469 (Task 8): `user` é `cardRole: 'title'`, `status` é `'highlight'`
  // e `actions` (Editar Usuário) é `'actions'`.
  describe('modo cards (PP-469)', () => {
    afterEach(() => {
      vi.clearAllMocks()
    })

    it('cartão mostra o nome do usuário como título, o status em destaque e o botão de ação', async () => {
      // `mockReturnValue` persistente (não `Once`): o `DataTable` re-renderiza
      // conforme a consulta sai de pending, e uma 2ª chamada a
      // `useListPreferences` cairia no mock padrão 'table' do topo do arquivo
      // (mesmo cuidado de `DataTable.test.tsx`).
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'cards',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
      try {
        mockList([aUser({})])
        renderUsers()

        expect(await screen.findByText('Maria Souza')).toBeInTheDocument()
        expect(screen.queryByRole('table')).not.toBeInTheDocument()
        expect(screen.getByText('Ativo')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Editar Usuário' })).toBeInTheDocument()
      } finally {
        vi.mocked(useListPreferences).mockReturnValue({
          columnOrder: undefined,
          hiddenColumns: [],
          viewMode: 'table',
          setPreference: vi.fn(),
          resetToDefault: vi.fn(),
          isLoading: false,
        })
      }
    })
  })

  // PP-470 (Task 5): `role` é a classificação menos crítica (nome/e-mail já
  // identificam a linha) e some primeiro em telas estreitas.
  describe('priority responsiva (PP-470)', () => {
    it('coluna "Perfil" tem priority low (some até md, só aparece em lg+)', async () => {
      mockList([aUser({})])
      renderUsers()

      await screen.findByText('Maria Souza')
      expect(screen.getByRole('columnheader', { name: 'Perfil' })).toHaveClass(
        'hidden',
        'lg:table-cell',
      )
    })

    // Achado 1 (revisão final PP-470): sem `priority: 'high'` na coluna que
    // identifica a linha, ela some junto com todas as colunas `'medium'`
    // (default) entre 640-767px, deixando a tabela sem jeito de saber qual
    // linha é qual.
    it('coluna "Usuário" (identifica a linha) nunca ganha classe de ocultação', async () => {
      mockList([aUser({})])
      renderUsers()

      await screen.findByText('Maria Souza')
      expect(screen.getByRole('columnheader', { name: 'Usuário' })).not.toHaveClass('hidden')
    })
  })
})
