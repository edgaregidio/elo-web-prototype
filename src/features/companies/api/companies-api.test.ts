import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { listCompanies, listCompanyUnits } from './companies-api'

vi.mock('../../../lib/api/api-client', () => ({
  apiRequest: vi.fn(),
}))

describe('companiesApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('mapeia a listagem de empresas', () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 })

    void listCompanies()
    void listCompanies({ search: 'porto', limit: 20 })

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/companies', { op: 'company.list' })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/companies?search=porto&limit=20', {
      op: 'company.list',
    })
  })

  it('mapeia as unidades de uma empresa, só as ativas quando pedido', () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })

    void listCompanyUnits('c-par', { active: true, limit: 200 })

    expect(apiRequest).toHaveBeenCalledWith('/companies/c-par/units?active=true&limit=200', {
      op: 'company.listUnits',
    })
  })

  it('codifica o id da empresa no caminho', () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })

    void listCompanyUnits('../users/x')

    expect(apiRequest).toHaveBeenCalledWith('/companies/..%2Fusers%2Fx/units', {
      op: 'company.listUnits',
    })
  })

  it('normaliza uma resposta vazia para uma página vazia', async () => {
    vi.mocked(apiRequest).mockResolvedValue(undefined)

    await expect(listCompanyUnits('c-par')).resolves.toEqual({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    })
  })
})
