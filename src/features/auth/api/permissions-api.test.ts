import { afterEach, describe, expect, it, vi } from 'vitest'
import { listPermissions } from './permissions-api'

afterEach(() => vi.unstubAllGlobals())

describe('listPermissions', () => {
  it('fails closed when the API sends a flag unknown to this web build', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify([
            {
              name: 'canInventPermission',
              label: 'Inventada',
              scope: 'gav',
              channel: 'web',
              exposesMonetaryTotals: false,
              description: '',
            },
          ]),
          { headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    await expect(listPermissions()).rejects.toThrow('canInventPermission')
  })
})
