import { afterEach, describe, expect, it, vi } from 'vitest'
import { listPermissions } from './permissions-api'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const definition = (name: string) => ({
  name,
  scope: 'gav',
  exposesMonetaryTotals: false,
  description: '',
})

describe('listPermissions', () => {
  it('drops flags unknown to this web build instead of failing the whole catalog', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify([definition('canInventPermission'), definition('canManageUsers')]),
          { headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    const permissions = await listPermissions()

    expect(permissions.map((p) => p.name)).toEqual(['canManageUsers'])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('canInventPermission'))
  })
})
