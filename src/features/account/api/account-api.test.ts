import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { ApiError } from '../../../lib/api/api-error'
import {
  createAccountAdjustment,
  downloadAccountExport,
  getAccountSummary,
  listAccountEntries,
} from './account-api'

// `createRequestUrl` fica real: o download precisa de uma URL de verdade para o `fetch`.
vi.mock('../../../lib/api/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api/api-client')>()
  return { ...actual, apiRequest: vi.fn() }
})

describe('accountApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('mapeia as rotas do resumo e da listagem da conta', () => {
    void getAccountSummary('est-1', { period: '2026-06' })
    void listAccountEntries('est-1', {
      period: '2026-06',
      direction: 'DEBIT',
      kind: 'MANUAL_ADJUSTMENT',
      limit: 50,
      offset: 100,
    })

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/establishments/est-1/account?period=2026-06', {
      op: 'account.summary',
    })
    const listUrl = vi.mocked(apiRequest).mock.calls[1][0] as string
    expect(listUrl).toContain('/establishments/est-1/account/entries?')
    expect(listUrl).toContain('period=2026-06')
    expect(listUrl).toContain('direction=DEBIT')
    expect(listUrl).toContain('kind=MANUAL_ADJUSTMENT')
    expect(listUrl).toContain('limit=50')
    expect(listUrl).toContain('offset=100')
  })

  it('o resumo sem período não manda parâmetro nenhum', () => {
    void getAccountSummary('est-1')

    expect(apiRequest).toHaveBeenCalledWith('/establishments/est-1/account', {
      op: 'account.summary',
    })
  })

  it('a listagem sem filtro não põe ponto de interrogação na URL', () => {
    void listAccountEntries('est-1')

    expect(apiRequest).toHaveBeenCalledWith('/establishments/est-1/account/entries', {
      op: 'account.entries',
    })
  })

  it('devolve uma página vazia quando a API não devolve corpo', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce(undefined)

    await expect(listAccountEntries('est-1', { limit: 50 })).resolves.toEqual({
      items: [],
      total: 0,
      limit: 50,
      offset: 0,
    })
  })

  it('lança o ajuste por POST, com o corpo do contrato', () => {
    void createAccountAdjustment('est-1', {
      direction: 'DEBIT',
      amountCents: 15000,
      note: 'Desconto negociado',
      occurredAt: '2026-06-30T12:00:00.000Z',
    })

    expect(apiRequest).toHaveBeenCalledWith('/establishments/est-1/account/entries', {
      op: 'account.adjust',
      method: 'POST',
      body: {
        direction: 'DEBIT',
        amountCents: 15000,
        note: 'Desconto negociado',
        occurredAt: '2026-06-30T12:00:00.000Z',
      },
    })
  })
})

describe('downloadAccountExport', () => {
  afterEach(() => vi.restoreAllMocks())

  it('leva o recorte e o format, nunca limit/offset', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      blob: () => Promise.resolve(new Blob(['x'])),
    } as Response)
    URL.createObjectURL = vi.fn().mockReturnValue('blob:http://localhost/x')
    URL.revokeObjectURL = vi.fn()

    await downloadAccountExport('est-1', 'xlsx', {
      period: '2026-06',
      direction: 'DEBIT',
      kind: 'STATEMENT_PAID',
    })

    const [url, options] = fetchSpy.mock.calls[0]
    expect(String(url)).toContain('/establishments/est-1/account/export?')
    expect(String(url)).toContain('format=xlsx')
    expect(String(url)).toContain('period=2026-06')
    expect(String(url)).toContain('direction=DEBIT')
    expect(String(url)).toContain('kind=STATEMENT_PAID')
    expect(String(url)).not.toContain('limit=')
    expect(String(url)).not.toContain('offset=')
    expect((options as RequestInit).headers).toMatchObject({
      Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  })

  it('pede o PDF com o Accept do PDF', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      blob: () => Promise.resolve(new Blob(['x'])),
    } as Response)
    URL.createObjectURL = vi.fn().mockReturnValue('blob:http://localhost/x')
    URL.revokeObjectURL = vi.fn()

    await downloadAccountExport('est-1', 'pdf')

    expect((fetchSpy.mock.calls[0][1] as RequestInit).headers).toMatchObject({
      Accept: 'application/pdf',
    })
  })

  it('propaga status e code do export como ApiError, sem traduzir nada', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 'ACCOUNT_EXPORT_ROW_LIMIT_EXCEEDED',
          message: 'The recorte has 25000 entries, above the export’s limit of 20000.',
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const error = await downloadAccountExport('est-1', 'pdf').catch((err: unknown) => err)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 422, code: 'ACCOUNT_EXPORT_ROW_LIMIT_EXCEEDED' })
  })

  it('um corpo de erro que não é JSON ainda vira ApiError com o status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<html>Bad Gateway</html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      }),
    )

    const error = await downloadAccountExport('est-1', 'pdf').catch((err: unknown) => err)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 502 })
  })
})
