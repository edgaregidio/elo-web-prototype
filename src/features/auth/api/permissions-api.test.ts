import { afterEach, describe, expect, it, vi } from 'vitest'
import { listPermissions } from './permissions-api'

afterEach(() => vi.unstubAllGlobals())

describe('listPermissions', () => {
  it('keeps the known catalog available when the API sends a newer flag', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify([
            {
              name: 'canViewAudit',
              scope: 'gav',
              exposesMonetaryTotals: true,
              description: '',
            },
            {
              name: 'canInventPermission',
              scope: 'gav',
              exposesMonetaryTotals: false,
              description: '',
            },
          ]),
          { headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    await expect(listPermissions()).resolves.toEqual([
      {
        name: 'canViewAudit',
        scope: 'gav',
        exposesMonetaryTotals: true,
        description: '',
      },
    ])
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('canInventPermission'))
  })
})
