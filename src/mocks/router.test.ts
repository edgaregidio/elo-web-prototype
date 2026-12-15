import { describe, expect, it } from 'vitest'
import { extractMockRoute } from './index'
import { handleMockRequest, resetMockDb } from './router'
import { getUserFromToken } from '../features/auth/storage/token-storage'

async function callMock(
  method: string,
  pathWithQuery: string,
  options?: { body?: unknown; token?: string },
) {
  const url = new URL(`http://localhost${pathWithQuery}`)
  const headers = new Headers()
  if (options?.token) headers.set('Authorization', `Bearer ${options.token}`)
  const init: RequestInit | undefined = options?.body
    ? { method, body: JSON.stringify(options.body), headers }
    : { method, headers }
  const res = await handleMockRequest(method, url.pathname, url.searchParams, headers, init)
  const isJson = res.headers.get('content-type')?.includes('application/json')
  return {
    status: res.status,
    data: isJson ? await res.json() : null,
    res,
  }
}

describe('Mock API router', () => {
  it('authenticates demo users with valid JWTs and serves /auth/me', async () => {
    resetMockDb()
    const login = await callMock('POST', '/auth/login', {
      body: { login: 'admin@gav.com.br', password: 'any' },
    })
    expect(login.status).toBe(200)
    expect(login.data.accessToken).toBeTruthy()
    expect(login.data.refreshToken).toBeTruthy()

    const parsed = getUserFromToken(login.data.accessToken)
    expect(parsed?.id).toBe('usr-admin-01')
    expect(parsed?.permissions.length).toBeGreaterThan(20)

    const me = await callMock('GET', '/auth/me', { token: login.data.accessToken })
    expect(me.status).toBe(200)
    expect(me.data.email).toBe('admin@gav.com.br')
    expect(me.data.memberships.length).toBeGreaterThan(0)
  })

  it('serves all main domain endpoints with populated fictitious data', async () => {
    resetMockDb()
    const login = await callMock('POST', '/auth/login', {
      body: { login: 'admin@gav.com.br', password: 'any' },
    })
    const token = login.data.accessToken as string

    const getEndpoints = [
      '/permissions',
      '/permissions/categories',
      '/dashboard/summary',
      '/dashboard/series',
      '/vouchers?withTotals=true',
      '/establishments',
      '/benefits',
      '/beneficiaries',
      '/companies',
      '/structure/pending',
      '/statements?withTotals=true',
      '/statement-windows',
      '/exceptions',
      '/reports/usage?from=2026-09&to=2026-12',
      '/reports/payouts',
      '/reports/ranking',
      '/reports/by-benefit',
      '/reports/aging',
      '/users',
      '/profiles',
      '/grant-requests',
      '/notifications',
      '/notifications/preferences',
      '/audit',
      '/security-events',
      '/sync-config',
      '/sync-config/status',
      '/sync-policy/status',
      '/sync-ops/replay/context',
      '/health',
    ]

    for (const ep of getEndpoints) {
      const result = await callMock('GET', ep, { token })
      expect(result.status, `GET ${ep}`).toBe(200)
      expect(result.data, `GET ${ep} body`).toBeTruthy()
    }
  })

  it('supports stateful mutations (issue voucher, validate/consume, transition statement)', async () => {
    resetMockDb()
    const login = await callMock('POST', '/auth/login', {
      body: { login: 'admin@gav.com.br', password: 'any' },
    })
    const token = login.data.accessToken as string

    const issued = await callMock('POST', '/vouchers', {
      token,
      body: { beneficiaryId: 'bnf-couple-01', benefitId: 'ben-01', valueCents: 20000 },
    })
    expect(issued.status).toBe(201)
    expect(issued.data.code).toBeTruthy()

    const consumed = await callMock('POST', '/validations', {
      token,
      body: {
        method: 'CODE',
        code: issued.data.code,
        idempotency_key: 'idem-test-1',
        occurred_at: new Date().toISOString(),
        action: 'CONSUME',
        offline: false,
      },
    })
    expect(consumed.status).toBe(200)
    expect(consumed.data.outcome).toBe('SUCCESS')

    const stmTransition = await callMock('PATCH', '/statements/stm-002', {
      token,
      body: { action: 'START_REVIEW' },
    })
    expect(stmTransition.status).toBe(200)
    expect(stmTransition.data.status).toBe('IN_REVIEW')
  })

  it('intercepts /api/* dev proxy URLs as well as direct API URLs', () => {
    expect(extractMockRoute('/api/auth/login')?.path).toBe('/auth/login')
    expect(extractMockRoute('/api/vouchers?status=AVAILABLE')?.path).toBe('/vouchers')
    expect(extractMockRoute('/api/vouchers?status=AVAILABLE')?.searchParams.get('status')).toBe(
      'AVAILABLE',
    )
    expect(extractMockRoute('/__mock-storage__/statements/stm-002/nf.pdf')?.path).toBe(
      '/__mock-storage__/statements/stm-002/nf.pdf',
    )
  })
})
