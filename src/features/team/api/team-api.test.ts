import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  createOperator,
  getOperator,
  listTeam,
  resetOperatorPassword,
  temporaryOperatorPassword,
  updateOperator,
} from './team-api'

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

  it('PP-647: cadastra por POST na rota do estabelecimento com o corpo recebido', () => {
    const body = {
      name: 'Ana',
      email: 'ana@loja.com',
      login: 'ana@loja.com',
      password: 'senha-definida-1',
    }
    void createOperator('est-1', body)
    expect(apiRequest).toHaveBeenCalledWith('/establishments/est-1/users', {
      op: 'team.create',
      method: 'POST',
      body,
    })
  })

  it('PP-729: abre o operador por id e atualiza por PATCH', () => {
    void getOperator('est-1', 'u 1')
    expect(apiRequest).toHaveBeenLastCalledWith('/establishments/est-1/users/u%201', {
      op: 'team.get',
    })
    void updateOperator('est-1', 'u1', { appAccessEnabled: false })
    expect(apiRequest).toHaveBeenLastCalledWith('/establishments/est-1/users/u1', {
      op: 'team.update',
      method: 'PATCH',
      body: { appAccessEnabled: false },
    })
  })

  it('PP-734: exigir nova senha e gerar a temporária são POST nas rotas do operador', () => {
    void resetOperatorPassword('est-1', 'u1')
    expect(apiRequest).toHaveBeenLastCalledWith('/establishments/est-1/users/u1/password-reset', {
      op: 'team.resetPassword',
      method: 'POST',
    })
    void temporaryOperatorPassword('est-1', 'u1')
    expect(apiRequest).toHaveBeenLastCalledWith(
      '/establishments/est-1/users/u1/temporary-password',
      { op: 'team.temporaryPassword', method: 'POST', cache: 'no-store' },
    )
  })
})
