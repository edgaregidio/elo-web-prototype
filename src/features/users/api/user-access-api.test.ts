import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  listAllCompanies,
  listBusinessUnits,
  listUserCities,
  listUserGrants,
  listUserMemberships,
  removeUserMembership,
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

  it('desempacota as páginas das leituras de acesso', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [{ permission: 'canManageUsers' }],
      total: 1,
      limit: 1,
      offset: 0,
    })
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

    await expect(listUserGrants('user-1')).resolves.toEqual([{ permission: 'canManageUsers' }])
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
  ['/users/user-1/grants', () => listUserGrants('user-1')],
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
