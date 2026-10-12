import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { Users } from './Users'
import type { User } from '../features/users/types/user.types'

vi.mock('../features/users/api/users-api', () => ({
  listUsers: vi.fn(async () => ({
    items: [
      row({ id: 'u-1', name: 'Ana', login: 'ana@gav.com.br', email: 'ana@gav.com.br' }),
      // Sem nome: o rótulo é o e-mail, nunca o `login` (obsoleto).
      row({ id: 'u-2', name: null, login: 'login.copia', email: 'beto@gav.com.br' }),
      // Conta legada sem e-mail: dito com todas as letras.
      row({ id: 'u-3', name: 'Legado', login: 'operador.legado', email: null }),
    ],
    total: 3,
    limit: 50,
    offset: 0,
  })),
}))

vi.mock('../features/roles/api/roles-api', () => ({ listRoles: vi.fn(async () => []) }))
vi.mock('../features/establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(),
  listEstablishments: vi.fn(async () => ({ items: [], total: 0, limit: 0, offset: 0 })),
}))

function row(overrides: Partial<User>): User {
  return {
    id: 'u',
    login: 'x',
    name: null,
    email: null,
    role: 'PARTNER_OPERATOR',
    permissions: [],
    establishmentId: null,
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('Users — a lista mostra o e-mail, não o login (PP-250)', () => {
  it('rótulo e segunda linha vêm do e-mail; o login não aparece', async () => {
    renderWithProviders(<Users />, { user: paganaUser({ permissions: ['canManageUsers'] }) })

    expect(await screen.findByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('ana@gav.com.br')).toBeInTheDocument()
    // Sem nome: o e-mail no lugar do nome (e de novo na linha do e-mail).
    expect(screen.getAllByText('beto@gav.com.br')).toHaveLength(2)
    expect(screen.queryByText('login.copia')).toBeNull()
    expect(screen.getByText('Sem e-mail cadastrado')).toBeInTheDocument()
    expect(screen.queryByText('operador.legado')).toBeNull()
  })
})
