import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { listTeam } from './team-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

beforeEach(() => vi.mocked(apiRequest).mockReset())

describe('team-api (PP-646)', () => {
  it('lista pela rota do estabelecimento com search/active/limit/offset', () => {
    void listTeam('est-1', { search: 'ana', active: false, limit: 10, offset: 20 })
    expect(apiRequest).toHaveBeenCalledWith(
      '/establishments/est-1/users?search=ana&active=false&limit=10&offset=20',
      { op: 'team.list' },
    )
  })

  it('sem parâmetros não leva query string; active true vai como "true"', () => {
    void listTeam('est-1')
    expect(apiRequest).toHaveBeenLastCalledWith('/establishments/est-1/users', { op: 'team.list' })
    void listTeam('est-1', { active: true })
    expect(apiRequest).toHaveBeenLastCalledWith('/establishments/est-1/users?active=true', {
      op: 'team.list',
    })
  })
})
