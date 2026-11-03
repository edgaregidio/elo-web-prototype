import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { adjudicateException, getException, listExceptions } from './exceptions-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

const mockApiRequest = vi.mocked(apiRequest)

describe('listExceptions', () => {
  beforeEach(() => mockApiRequest.mockReset())

  it('sem filtros, chama GET /exceptions sem parâmetros', () => {
    void listExceptions()
    expect(apiRequest).toHaveBeenCalledWith('/exceptions?', { op: 'exception.list' })
  })

  it('status único vai como parâmetro simples', () => {
    void listExceptions({ status: 'OPEN' })
    expect(apiRequest).toHaveBeenCalledWith('/exceptions?status=OPEN', { op: 'exception.list' })
  })

  it('status múltiplo (array) vira parâmetro repetido', () => {
    void listExceptions({ status: ['OPEN', 'SETTLED_PARTIAL'] })
    expect(apiRequest).toHaveBeenCalledWith('/exceptions?status=OPEN&status=SETTLED_PARTIAL', {
      op: 'exception.list',
    })
  })

  it('establishment, period e openedFrom/To', () => {
    void listExceptions({
      establishment: 'est-1',
      period: '2026-07',
      openedFrom: '2026-05-01',
      openedTo: '2026-05-31',
      sort: '-openedAt',
      limit: 10,
      offset: 20,
    })
    expect(apiRequest).toHaveBeenCalledWith(
      '/exceptions?establishment=est-1&period=2026-07&openedFrom=2026-05-01&openedTo=2026-05-31&sort=-openedAt&limit=10&offset=20',
      { op: 'exception.list' },
    )
  })
})

describe('getException', () => {
  beforeEach(() => mockApiRequest.mockReset())

  it('GET /exceptions/{id}', () => {
    void getException('e-1')
    expect(apiRequest).toHaveBeenCalledWith('/exceptions/e-1', { op: 'exception.get' })
  })
})

describe('adjudicateException', () => {
  beforeEach(() => mockApiRequest.mockReset())

  it('PATCH /exceptions/{id}, devolve a exception de dentro do wrapper', async () => {
    mockApiRequest.mockResolvedValue({ exception: { id: 'e-1', status: 'APPROVED' } })

    const result = await adjudicateException('e-1', { decision: 'APPROVED' })

    expect(apiRequest).toHaveBeenCalledWith('/exceptions/e-1', {
      op: 'exception.adjudicate',
      method: 'PATCH',
      body: { decision: 'APPROVED' },
    })
    expect(result).toEqual({ id: 'e-1', status: 'APPROVED' })
  })
})
