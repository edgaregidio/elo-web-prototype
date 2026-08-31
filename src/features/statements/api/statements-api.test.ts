import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  attachStatementDocument,
  getStatementDetail,
  listStatements,
  transitionStatement,
} from './statements-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('statementsApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('mapeia as rotas de listagem e detalhe de extratos', () => {
    void listStatements({ establishment: 'est-123', period: '2026-07' })
    void getStatementDetail('stmt-123')

    expect(apiRequest).toHaveBeenNthCalledWith(
      1,
      '/statements?establishment=est-123&period=2026-07',
      { op: 'statement.list' },
    )
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/statements/stmt-123', { op: 'statement.get' })
  })

  it('mapeia transição de status e anexo de notas fiscais', () => {
    void transitionStatement('stmt-123', { action: 'MARK_PAID' })
    void attachStatementDocument('stmt-123', { key: 'uploads/nf.pdf' })

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/statements/stmt-123', {
      op: 'statement.transition',
      method: 'PATCH',
      body: { action: 'MARK_PAID' },
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/statements/stmt-123/attachment', {
      op: 'statement.attach',
      method: 'POST',
      body: { key: 'uploads/nf.pdf' },
    })
  })

  it('devolve o envelope, tolerando array cru', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({ items: [], total: 7, limit: 20, offset: 0 })
    await expect(listStatements({ establishment: 'e1', limit: 20 })).resolves.toEqual({
      items: [],
      total: 7,
      limit: 20,
      offset: 0,
    })

    // O backend ja devolve pagina, mas a rota antiga devolvia array cru e o
    // resto deste arquivo tolera as duas formas.
    vi.mocked(apiRequest).mockResolvedValueOnce([])
    await expect(listStatements()).resolves.toEqual({
      items: [],
      total: 0,
      limit: 0,
      offset: 0,
    })
  })
})
