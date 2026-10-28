import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  listAllCompanies,
  listBusinessUnits,
  listUserCities,
  listUserGrants,
  listUserMemberships,
  removeUserMembership,
  revokeUserPermission,
  setUserCities,
  setUserMembership,
} from './user-access-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('user-access-api', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())
  it('substitui a lista completa de salas do vínculo', () => {
    void setUserMembership('user-1', 'company-1', ['unit-1', 'unit-2'])
    expect(apiRequest).toHaveBeenCalledWith('/users/user-1/memberships/company-1', {
      method: 'PUT',
      body: { unitIds: ['unit-1', 'unit-2'] },
    })
  })

  it('remove o vínculo do usuário com uma empresa', () => {
    void removeUserMembership('user-1', 'company-1')
    expect(apiRequest).toHaveBeenCalledWith('/users/user-1/memberships/company-1', {
      method: 'DELETE',
    })
  })

  it('envia uma lista vazia para retornar às cidades derivadas das salas', () => {
    void setUserCities('user-1', [])
    expect(apiRequest).toHaveBeenCalledWith('/users/user-1/cities', {
      method: 'PUT',
      body: { cityIds: [] },
    })
  })

  it('PP-385: concessões são UMA página do servidor, com os filtros do PP-288', async () => {
    const response = { items: [{ permission: 'canManageUsers' }], total: 31, limit: 20, offset: 20 }
    vi.mocked(apiRequest).mockResolvedValueOnce(response)
    await expect(
      listUserGrants('user-1', {
        status: 'REVOKED',
        createdFrom: '2026-08-01T03:00:00.000Z',
        createdTo: '2026-09-01T03:00:00.000Z',
        limit: 20,
        offset: 20,
      }),
    ).resolves.toEqual(response)
    expect(apiRequest).toHaveBeenCalledTimes(1)
    const [path, options] = vi.mocked(apiRequest).mock.calls[0]
    expect(options).toEqual({ op: 'user.listGrants' })
    const url = new URL(path as string, 'https://x.invalid')
    expect(url.pathname).toBe('/users/user-1/grants')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      status: 'REVOKED',
      createdFrom: '2026-08-01T03:00:00.000Z',
      createdTo: '2026-09-01T03:00:00.000Z',
      limit: '20',
      offset: '20',
    })
  })

  it('PP-385: sem filtros, não manda query (padrão da API: todas, -createdAt, 50)', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({ items: [], total: 0, limit: 50, offset: 0 })
    await listUserGrants('user-1')
    expect(apiRequest).toHaveBeenCalledWith('/users/user-1/grants', { op: 'user.listGrants' })
  })

  it('PP-384: revogar é DELETE com a operação própria (404 = já revogada)', () => {
    void revokeUserPermission('user-1', 'canManageUsers')
    expect(apiRequest).toHaveBeenCalledWith('/users/user-1/grants/canManageUsers', {
      op: 'user.revokeGrant',
      method: 'DELETE',
    })
  })

  it('PP-362: revogar leva o motivo opcional na query, aparado; em branco não vai', () => {
    void revokeUserPermission('user-1', 'canManageUsers', '  pedido do gestor & cia  ')
    expect(apiRequest).toHaveBeenLastCalledWith(
      '/users/user-1/grants/canManageUsers?reason=pedido+do+gestor+%26+cia',
      { op: 'user.revokeGrant', method: 'DELETE' },
    )
    void revokeUserPermission('user-1', 'canManageUsers', '   ')
    expect(apiRequest).toHaveBeenLastCalledWith('/users/user-1/grants/canManageUsers', {
      op: 'user.revokeGrant',
      method: 'DELETE',
    })
  })

  it('desempacota as páginas das leituras de acesso', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [{ companyId: 'company-1' }],
      total: 1,
      limit: 1,
      offset: 0,
    })
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [{ id: 'city-1' }],
      total: 1,
      limit: 1,
      offset: 0,
    })

    await expect(listUserMemberships('user-1')).resolves.toEqual([{ companyId: 'company-1' }])
    await expect(listUserCities('user-1')).resolves.toEqual([{ id: 'city-1' }])
  })
})

it.each([
  ['/companies', listAllCompanies],
  [
    '/companies/company-1/units?active=true',
    () => listBusinessUnits('company-1').then((result) => result.items),
  ],
  ['/users/user-1/cities', () => listUserCities('user-1')],
  ['/users/user-1/memberships', () => listUserMemberships('user-1')],
])('carrega todas as páginas de %s', async (path, load) => {
  vi.mocked(apiRequest).mockReset()
  vi.mocked(apiRequest).mockResolvedValueOnce({
    items: [{ id: 'first' }],
    total: 2,
    limit: 1,
    offset: 0,
  })
  vi.mocked(apiRequest).mockResolvedValueOnce({
    items: [{ id: 'second' }],
    total: 2,
    limit: 1,
    offset: 1,
  })
  await expect(load()).resolves.toEqual([{ id: 'first' }, { id: 'second' }])
  expect(apiRequest).toHaveBeenLastCalledWith(
    `${path}${path.includes('?') ? '&' : '?'}limit=100&offset=1`,
  )
})

it('recusa lista parcial se a API não entregar a próxima página', async () => {
  vi.mocked(apiRequest).mockReset()
  vi.mocked(apiRequest).mockResolvedValue({
    items: [{ id: 'first' }],
    total: 2,
    limit: 1,
    offset: 0,
  })
  await expect(listUserMemberships('user-1')).rejects.toThrow('página')
})
