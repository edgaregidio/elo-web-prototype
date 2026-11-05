import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest, downloadFile } from '../../../lib/api/api-client'
import { ApiError } from '../../../lib/api/api-error'
import {
  downloadVoucherExport,
  downloadVoucherPdf,
  getVoucher,
  getVoucherNotifications,
  getVoucherTimeline,
  getVoucherTse,
  issueVoucher,
  listVouchers,
  sendVoucherEmail,
} from './vouchers-api'

// `createRequestUrl` fica real. `downloadFile` é mockado: o export de vouchers
// delega a ele o download inteiro (mesma sequência do export da conta), e a
// chamada a `apiRequest` DENTRO do api-client não passaria por este mock.
vi.mock('../../../lib/api/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api/api-client')>()
  return { ...actual, apiRequest: vi.fn(), downloadFile: vi.fn() }
})

describe('vouchersApi', () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockReset()
    vi.mocked(downloadFile).mockReset()
  })

  it('deve mandar empresa e salas (repetidas) do recorte (PP-106)', () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [], total: 0, limit: 1, offset: 0 })
    void listVouchers({ company: 'c1', salesUnit: ['u1', 'u2'], limit: 1 })

    expect(apiRequest).toHaveBeenCalledWith(
      '/vouchers?company=c1&salesUnit=u1&salesUnit=u2&limit=1',
      {
        op: 'voucher.list',
      },
    )
  })

  it('leva o filtro de tipo de beneficiário para a query da listagem', () => {
    void listVouchers({ beneficiaryKind: 'COMPANY' })

    expect(apiRequest).toHaveBeenCalledWith('/vouchers?beneficiaryKind=COMPANY', {
      op: 'voucher.list',
    })
  })

  it('leva o intervalo de cancelamento para a query da listagem', () => {
    void listVouchers({
      status: 'CANCELLED',
      cancelledFrom: '2026-12-01T00:00:00.000Z',
      cancelledTo: '2027-01-01T00:00:00.000Z',
    })

    expect(apiRequest).toHaveBeenCalledWith(
      '/vouchers?status=CANCELLED&cancelledFrom=2026-12-01T00%3A00%3A00.000Z&cancelledTo=2027-01-01T00%3A00%3A00.000Z',
      { op: 'voucher.list' },
    )
  })

  it('leva e-mail e telefone do beneficiário para a listagem (PP-598)', () => {
    void listVouchers({ beneficiaryEmail: 'maria@', beneficiaryPhone: '+5562999999999' })

    const url = vi.mocked(apiRequest).mock.calls.at(-1)?.[0] as string
    const params = new URLSearchParams(url.split('?')[1])
    expect(params.get('beneficiaryEmail')).toBe('maria@')
    expect(params.get('beneficiaryPhone')).toBe('+5562999999999')
  })

  it('repassa totals quando presentes, e devolve undefined quando ausentes', async () => {
    const totals = { count: 3, sumCents: 45000, quantitativeCount: 1 }
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [],
      total: 3,
      limit: 1,
      offset: 0,
      totals,
    })
    await expect(listVouchers({ limit: 1 })).resolves.toEqual({
      items: [],
      total: 3,
      limit: 1,
      offset: 0,
      totals,
    })

    vi.mocked(apiRequest).mockResolvedValueOnce({ items: [], total: 3, limit: 1, offset: 0 })
    const semTotals = await listVouchers({ limit: 1 })
    expect(semTotals.totals).toBeUndefined()

    vi.mocked(apiRequest).mockResolvedValueOnce([])
    const cru = await listVouchers()
    expect(cru.items).toEqual([])
    expect(cru.totals).toBeUndefined()
  })

  it('leva o filtro de tipo de valor (quantitative) para a query, e só quando definido', () => {
    void listVouchers({ quantitative: true })
    void listVouchers({ quantitative: false })
    void listVouchers({})

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/vouchers?quantitative=true', {
      op: 'voucher.list',
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/vouchers?quantitative=false', {
      op: 'voucher.list',
    })
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/vouchers', { op: 'voucher.list' })
  })

  it('mapeia as rotas de consulta de vouchers', () => {
    void listVouchers()
    void listVouchers({ status: 'AVAILABLE', period: '2026-03', sort: '-issuedAt' })
    void getVoucher('K7M2QX')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/vouchers', { op: 'voucher.list' })
    expect(apiRequest).toHaveBeenNthCalledWith(
      2,
      '/vouchers?status=AVAILABLE&period=2026-03&sort=-issuedAt',
      { op: 'voucher.list' },
    )
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/vouchers/K7M2QX', { op: 'voucher.get' })
  })

  it('codifica id/código no caminho (sem "/", "?" ou "#" crus)', () => {
    for (const raw of ['a/b', 'x?y=1', 'z#w', 'a/../b', '%2e%2e']) {
      vi.mocked(apiRequest).mockReset()
      const enc = encodeURIComponent(raw)
      void getVoucher(raw)
      void getVoucherTimeline(raw)
      void getVoucherNotifications(raw)
      void getVoucherTse(raw)
      void sendVoucherEmail({ voucherId: raw })
      expect(vi.mocked(apiRequest).mock.calls.map((c) => c[0])).toEqual([
        `/vouchers/${enc}`,
        `/vouchers/${enc}/timeline`,
        `/vouchers/${enc}/notifications`,
        `/vouchers/${enc}/tse`,
        `/vouchers/${enc}/send-email`,
      ])
    }
  })

  it('recusa "." e ".." como id (segmento de ponto que o URL resolveria), sem chamar a API', async () => {
    for (const raw of ['.', '..']) {
      await expect(getVoucher(raw)).rejects.toMatchObject({ status: 404 })
      await expect(getVoucherTimeline(raw)).rejects.toMatchObject({ status: 404 })
      await expect(getVoucherNotifications(raw)).rejects.toMatchObject({ status: 404 })
      await expect(getVoucherTse(raw)).rejects.toMatchObject({ status: 404 })
      await expect(sendVoucherEmail({ voucherId: raw })).rejects.toMatchObject({ status: 404 })
      await expect(downloadVoucherPdf(raw)).rejects.toMatchObject({ status: 404 })
    }
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('codifica o id no caminho do PDF', async () => {
    vi.mocked(apiRequest).mockRejectedValueOnce(new Error('x'))
    await downloadVoucherPdf('a/b?c#d').catch(() => undefined)
    expect(vi.mocked(apiRequest).mock.calls[0][0]).toBe(
      `/vouchers/${encodeURIComponent('a/b?c#d')}/pdf`,
    )
  })

  it('leva empresa emissora e sala de vendas no corpo da emissão, e só quando informadas', () => {
    void issueVoucher({ beneficiaryId: 'b1', benefitId: 'bf1' })
    void issueVoucher({
      beneficiaryId: 'b1',
      benefitId: 'bf1',
      origin: 'INTERNAL',
      issuerCompanyId: 'c-par',
      salesUnitId: 'u-dia',
    })

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/vouchers', {
      op: 'voucher.issue',
      method: 'POST',
      // Sem origem, o corpo vai sem ela e a API aplica o padrão (INTERNAL).
      body: { beneficiaryId: 'b1', benefitId: 'bf1' },
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/vouchers', {
      op: 'voucher.issue',
      method: 'POST',
      body: {
        beneficiaryId: 'b1',
        benefitId: 'bf1',
        origin: 'INTERNAL',
        issuerCompanyId: 'c-par',
        salesUnitId: 'u-dia',
      },
    })
  })

  it('mapeia a rota de envio de e-mail do voucher', () => {
    void sendVoucherEmail({ voucherId: 'v-123', email: 'override@example.com' })

    expect(apiRequest).toHaveBeenCalledWith('/vouchers/v-123/send-email', {
      op: 'voucher.sendEmail',
      method: 'POST',
      body: { email: 'override@example.com' },
    })
  })

  it('solicita o PDF do voucher pelo api-client (com renovação de token), como Blob', async () => {
    const mockBlob = new Blob(['pdf-content'], { type: 'application/pdf' })
    vi.mocked(apiRequest).mockResolvedValueOnce(mockBlob)
    URL.createObjectURL = vi.fn().mockReturnValue('blob:http://localhost/pdf')
    URL.revokeObjectURL = vi.fn()

    await downloadVoucherPdf('v-123')
    expect(apiRequest).toHaveBeenCalledWith('/vouchers/v-123/pdf', {
      op: 'voucher.pdf',
      blob: true,
      headers: { Accept: 'application/pdf' },
      timeoutMs: 60_000,
      skipHealthNotification: true,
    })
    expect(URL.createObjectURL).toHaveBeenCalledWith(mockBlob)
  })

  it('PDF com 204 (sem arquivo): erro tratado, sem tentar baixar', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce(undefined)
    URL.createObjectURL = vi.fn()
    await expect(downloadVoucherPdf('v-123')).rejects.toThrow(
      'Não foi possível baixar o PDF do voucher.',
    )
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('pede withTotals=true quando solicitado, e nada quando não', () => {
    void listVouchers({ status: 'CONSUMED', withTotals: true })
    void listVouchers({ status: 'CONSUMED' })

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/vouchers?status=CONSUMED&withTotals=true', {
      op: 'voucher.list',
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/vouchers?status=CONSUMED', {
      op: 'voucher.list',
    })
  })

  it('pede view=detailed_statement quando solicitado (PP-327), e nada quando não', () => {
    void listVouchers({ withTotals: true, view: 'detailed_statement' })
    void listVouchers({ withTotals: true })

    expect(apiRequest).toHaveBeenNthCalledWith(
      1,
      '/vouchers?withTotals=true&view=detailed_statement',
      {
        op: 'voucher.list',
      },
    )
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/vouchers?withTotals=true', {
      op: 'voucher.list',
    })
  })

  it('leva os filtros e o format para o export, nunca limit/offset/sort, passando por downloadFile', async () => {
    vi.mocked(downloadFile).mockResolvedValueOnce(undefined)

    await downloadVoucherExport('xlsx', {
      establishment: 'est-1',
      status: 'CONSUMED',
    })

    const [path, accept, filename, options] = vi.mocked(downloadFile).mock.calls[0]
    expect(path).toContain('/vouchers/export?')
    expect(path).toContain('format=xlsx')
    expect(path).toContain('establishment=est-1')
    expect(path).toContain('status=CONSUMED')
    expect(path).not.toContain('limit=')
    expect(path).not.toContain('offset=')
    expect(accept).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    expect(filename).toBe('extrato-detalhado.xlsx')
    expect(options).toEqual({ op: 'voucher.export' })
  })

  it('propaga status e code do export como ApiError, sem traduzir nada', async () => {
    // Este teste afirmava que a CAMADA DE API devolvia a frase em português.
    // Devolvia mesmo: ela preferia `errorData.message` — o inglês do
    // servidor — e caía numa frase pt-BR só quando o corpo vinha sem
    // mensagem. Quem escolhe a frase é a tela; aqui só se carrega o que o
    // backend promete estável — e agora é `apiRequest` (via `downloadFile`)
    // quem monta o `ApiError`, não esta função.
    vi.mocked(downloadFile).mockRejectedValueOnce(
      new ApiError({
        message: 'A API respondeu com status 422',
        status: 422,
        responseBody: {
          code: 'VOUCHER_EXPORT_ROW_LIMIT_EXCEEDED',
          message: "The filtered recorte has 25000 rows, above the export's limit of 20000.",
        },
      }),
    )

    const error = await downloadVoucherExport('pdf').catch((err: unknown) => err)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 422,
      code: 'VOUCHER_EXPORT_ROW_LIMIT_EXCEEDED',
    })
  })
})
