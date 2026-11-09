import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest, downloadFile } from '../../../lib/api/api-client'
import {
  attachStatementDocument,
  exportStatement,
  getStatementDetail,
  listStatements,
  transitionStatement,
} from './statements-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn(), downloadFile: vi.fn() }))

describe('statementsApi', () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockReset()
    vi.mocked(downloadFile).mockReset()
  })

  it('exportStatement baixa o PDF e o Excel pela rota da API, lendo o nome do header', async () => {
    vi.mocked(downloadFile).mockResolvedValue(undefined)

    await exportStatement('stmt-1', 'pdf', 'extrato-lugano-2026-08.pdf')
    await exportStatement('stmt-1', 'xlsx', 'extrato-lugano-2026-08.xlsx')

    expect(downloadFile).toHaveBeenNthCalledWith(
      1,
      '/statements/stmt-1/export?format=pdf',
      'application/pdf',
      'extrato-lugano-2026-08.pdf',
      { op: 'statement.export', filenameFromResponse: true },
    )
    expect(downloadFile).toHaveBeenNthCalledWith(
      2,
      '/statements/stmt-1/export?format=xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'extrato-lugano-2026-08.xlsx',
      { op: 'statement.export', filenameFromResponse: true },
    )
  })

  it('exportStatement propaga o erro da API sem engolir', async () => {
    const failure = new Error('429')
    vi.mocked(downloadFile).mockRejectedValue(failure)
    await expect(exportStatement('s', 'pdf', 'x.pdf')).rejects.toBe(failure)
  })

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

  it('monta intervalo de período e múltiplos status', () => {
    void listStatements({ establishment: 'e1', periodFrom: '2026-07', periodTo: '2026-09' })
    void listStatements({ status: ['PENDING_ATTACHMENT', 'REJECTED'] })
    void listStatements({ status: 'APPROVED' })

    const op = { op: 'statement.list' }
    expect(apiRequest).toHaveBeenNthCalledWith(
      1,
      '/statements?establishment=e1&periodFrom=2026-07&periodTo=2026-09',
      op,
    )
    expect(apiRequest).toHaveBeenNthCalledWith(
      2,
      '/statements?status=PENDING_ATTACHMENT&status=REJECTED',
      op,
    )
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/statements?status=APPROVED', op)
  })

  it('leva empresa e uma ou várias salas (PP-197/PP-198)', () => {
    void listStatements({ company: 'co-1', salesUnit: ['u-1', 'u-2'] })
    void listStatements({ salesUnit: 'u-3' })

    const op = { op: 'statement.list' }
    expect(apiRequest).toHaveBeenNthCalledWith(
      1,
      '/statements?company=co-1&salesUnit=u-1&salesUnit=u-2',
      op,
    )
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/statements?salesUnit=u-3', op)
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

  it('monta company, sort e withTotals (PP-428)', () => {
    void listStatements({
      company: 'c-par',
      sort: '-statusChangedAt',
      withTotals: true,
      limit: 50,
    })

    expect(apiRequest).toHaveBeenCalledWith(
      '/statements?company=c-par&sort=-statusChangedAt&limit=50&withTotals=true',
      { op: 'statement.list' },
    )
  })

  it('devolve o bloco totals quando a API manda', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [],
      total: 12,
      limit: 50,
      offset: 0,
      totals: { count: 12, consumedCount: 38, issuedCount: 42, expiredCount: 3, sumCents: 480000 },
    })

    await expect(listStatements({ withTotals: true })).resolves.toEqual({
      items: [],
      total: 12,
      limit: 50,
      offset: 0,
      totals: { count: 12, consumedCount: 38, issuedCount: 42, expiredCount: 3, sumCents: 480000 },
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

  it('entrega o motivo da rejeição que a lista devolve, e tolera a lista sem ele (PP-339)', async () => {
    const rejeitado = {
      id: 'st-1',
      period: '2026-08',
      status: 'REJECTED',
      consumedCount: 1,
      exceptionsApprovedCount: 0,
      totalDueCents: 5_000,
      statusChangedAt: '2026-09-02T12:00:00.000Z',
    }
    // Com o campo: chega à tela como veio, sem tradução nem renome.
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [{ ...rejeitado, reason: 'CNPJ da nota diverge do faturado' }],
      total: 1,
      limit: 200,
      offset: 0,
    })
    const comMotivo = await listStatements({ period: '2026-08' })
    expect(comMotivo.items[0].reason).toBe('CNPJ da nota diverge do faturado')

    // Sem o campo (API anterior): a linha vem inteira, só sem motivo.
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [rejeitado],
      total: 1,
      limit: 200,
      offset: 0,
    })
    const semMotivo = await listStatements({ period: '2026-08' })
    expect(semMotivo.items[0]).toEqual(rejeitado)
    expect(semMotivo.items[0].reason).toBeUndefined()
  })
})
