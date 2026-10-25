import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  listEstablishmentCities,
  listEstablishmentSegments,
  getEstablishment,
  listEstablishments,
  updateEstablishment,
} from './establishments-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('establishmentsApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('mapeia as rotas de consulta', () => {
    void listEstablishments()
    void getEstablishment('establishment-id')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/establishments', { op: 'establishment.list' })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/establishments/establishment-id', {
      op: 'establishment.get',
    })
  })

  it('mapeia a atualização', () => {
    void updateEstablishment('establishment-id', { invoicePaymentTermDays: 30 })

    expect(apiRequest).toHaveBeenCalledWith('/establishments/establishment-id', {
      op: 'establishment.update',
      method: 'PATCH',
      body: { invoicePaymentTermDays: 30 },
    })
  })

  it('mapeia as rotas de valores distintos', () => {
    void listEstablishmentCities({ search: 'goi', limit: 20 })
    void listEstablishmentSegments()

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/establishments/cities?search=goi&limit=20', {
      op: 'establishment.facets',
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/establishments/segments', {
      op: 'establishment.facets',
    })
  })
})
