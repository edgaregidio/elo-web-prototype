import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes, useLocation } from 'react-router-dom'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { PartnerUsersTab } from './PartnerUsersTab'
import { ApiError } from '../../../lib/api/api-error'
import { listUsers } from '../../users/api/users-api'
import { listProfiles } from '../../profiles/api/profiles-api'
import type { User } from '../../users/types/user.types'

vi.mock('../../users/api/users-api', () => ({ listUsers: vi.fn() }))
vi.mock('../../profiles/api/profiles-api', () => ({ listProfiles: vi.fn() }))

function user(over: Partial<User>): User {
  return {
    id: 'u1',
    login: 'ana',
    name: 'Ana Souza',
    email: 'ana@x.com',
    active: true,
    role: 'r1',
    ...over,
  } as User
}
const page = (items: User[]) => ({ items, total: items.length, limit: 10, offset: 0 })

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname + l.search}</p>
}

function render(route = '/parceiros/p1/usuarios') {
  return renderWithProviders(
    <Routes>
      <Route path="/parceiros/:id/usuarios" element={<PartnerUsersTab partnerId="p1" />} />
      <Route path="*" element={<Where />} />
    </Routes>,
    { user: paganaUser({ permissions: ['canManageMasterData'] }), initialEntries: [route] },
  )
}

afterEach(() => {
  vi.mocked(listUsers).mockReset()
  vi.mocked(listProfiles).mockReset()
})

describe('PartnerUsersTab', () => {
  it('lista com rótulo do perfil, e-mail e status', async () => {
    vi.mocked(listProfiles).mockResolvedValue([
      { id: 'r1', name: 'gerente', label: 'Gerente' },
    ] as never)
    vi.mocked(listUsers).mockResolvedValue(
      page([
        user({}),
        user({ id: 'u2', name: null, email: null, login: 'bob', active: false }),
      ] as never),
    )
    render()
    expect(await screen.findByText('Ana Souza')).toBeTruthy()
    expect((await screen.findAllByText('Gerente')).length).toBe(2)
    expect(screen.getByText('ana@x.com')).toBeTruthy()
    expect(screen.getByRole('cell', { name: 'Ativo' })).toBeTruthy()
    expect(screen.getByRole('cell', { name: 'Inativo' })).toBeTruthy()
    // PP-250: conta legada sem e-mail — dito assim, não o login (que não entra).
    expect(screen.getAllByText('bob').length).toBe(1)
    expect(screen.getByText('Sem e-mail cadastrado')).toBeTruthy()
    expect(listUsers).toHaveBeenCalledWith(expect.objectContaining({ establishment: 'p1' }))
  })

  it('clicar na linha navega para /usuarios/:id', async () => {
    vi.mocked(listProfiles).mockResolvedValue([])
    vi.mocked(listUsers).mockResolvedValue(page([user({})]))
    render()
    await userEvent.click(await screen.findByText('Ana Souza'))
    expect((await screen.findByTestId('where')).textContent).toBe('/usuarios/u1')
  })

  it('botão leva a /usuarios/novo', async () => {
    vi.mocked(listProfiles).mockResolvedValue([])
    vi.mocked(listUsers).mockResolvedValue(page([user({})]))
    render()
    await userEvent.click(await screen.findByRole('button', { name: 'Novo usuário do parceiro' }))
    expect((await screen.findByTestId('where')).textContent).toBe('/usuarios/novo')
  })

  it('vazio mostra mensagem', async () => {
    vi.mocked(listProfiles).mockResolvedValue([])
    vi.mocked(listUsers).mockResolvedValue(page([]))
    render()
    expect(await screen.findByText('Nenhum usuário encontrado.')).toBeTruthy()
  })

  it('403 mostra o bloco sem permissão', async () => {
    vi.mocked(listProfiles).mockResolvedValue([])
    vi.mocked(listUsers).mockRejectedValue(new ApiError({ message: 'Forbidden', status: 403 }))
    render()
    expect(await screen.findByText('Sem permissão para ver este bloco.')).toBeTruthy()
  })
})
