import { afterEach, describe, expect, it, vi } from 'vitest'
import { listPermissionCategories, listPermissions } from './permissions-api'

afterEach(() => vi.unstubAllGlobals())

function serve(body: unknown) {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }),
    )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('listPermissions', () => {
  it('PP-473: devolve tudo o que a API manda, inclusive v2 e nomes que esta build não conhece', async () => {
    const body = [
      {
        name: 'voucher.view',
        category: 'voucher',
        channel: 'both',
        exposesMonetaryTotals: false,
        exposesPersonalData: true,
        description: 'Ver vouchers e seu histórico',
        requires: [],
        deprecated: false,
        replacedBy: [],
      },
      {
        name: 'canViewAudit',
        category: null,
        scope: 'gav',
        channel: 'web',
        exposesMonetaryTotals: true,
        exposesPersonalData: true,
        description: 'Read the audit trail.',
        requires: [],
        deprecated: true,
        replacedBy: ['audit.view'],
      },
      {
        name: 'canInventPermission',
        scope: 'gav',
        channel: 'web',
        exposesMonetaryTotals: false,
        description: '',
      },
    ]
    serve(body)

    await expect(listPermissions()).resolves.toEqual(body)
  })
})

describe('listPermissionCategories', () => {
  it('lê GET /permissions/categories na ordem da API', async () => {
    const body = [
      { key: 'voucher', label: 'Vouchers', description: 'Vouchers.' },
      { key: 'validation', label: 'Validação', description: 'Baixa.' },
    ]
    const fetchMock = serve(body)

    await expect(listPermissionCategories()).resolves.toEqual(body)
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/permissions\/categories$/)
  })
})
