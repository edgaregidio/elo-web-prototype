import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  UnexpectedSyncPolicyResponseError,
  getSyncPolicyStatus,
  writeCompanySyncPolicy,
  writeUnitSyncPolicy,
} from './sync-policy-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

const STATUS = {
  push: {
    status: 'CONFIRMED',
    version: 12,
    requestedAt: '2026-10-08T12:00:00.000Z',
    acceptedAt: '2026-10-08T12:00:01.000Z',
    error: null,
    backfillJobs: [],
  },
  remote: {
    reachable: true,
    present: true,
    version: 12,
    receivedAt: '2026-10-08T12:00:01.000Z',
    appliedAt: null,
    matchesPublished: true,
    ledgerActive: 3,
    ledgerFrozen: 0,
    error: null,
    readAt: '2026-10-08T12:00:02.000Z',
  },
}

describe('sync-policy-api (PP-345)', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('lê o status com op', async () => {
    vi.mocked(apiRequest).mockResolvedValue(STATUS)
    const out = await getSyncPolicyStatus()
    expect(apiRequest).toHaveBeenCalledWith('/sync-policy/status', { op: 'syncPolicy.status' })
    expect(out.push).toMatchObject({ status: 'CONFIRMED', version: 12 })
    expect(out.remote).toMatchObject({ version: 12, matchesPublished: true, ledgerActive: 3 })
  })

  it('status fora do vocabulário é erro', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ ...STATUS, push: { ...STATUS.push, status: 'X' } })
    await expect(getSyncPolicyStatus()).rejects.toBeInstanceOf(UnexpectedSyncPolicyResponseError)
  })

  it('PUT da empresa manda a política inteira e devolve a versão', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ version: 13, status: 'ACTIVE' })
    const body = {
      status: 'ACTIVE' as const,
      syncVouchers: true,
      sendIssuedEmail: false,
      syncFrom: '2026-10-08T03:00:00.000Z',
    }
    await expect(writeCompanySyncPolicy('c-1', body)).resolves.toEqual({ version: 13 })
    expect(apiRequest).toHaveBeenCalledWith('/companies/c-1/sync-policy', {
      method: 'PUT',
      body,
      op: 'syncPolicy.writeCompany',
    })
  })

  it('PUT da unidade herdando a data vai SEM a chave syncFrom', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ version: 14 })
    await writeUnitSyncPolicy('u-1', {
      status: 'ACTIVE',
      syncVouchers: true,
      sendIssuedEmail: true,
    })
    const [, options] = vi.mocked(apiRequest).mock.calls[0]
    expect(options).toMatchObject({ method: 'PUT', op: 'syncPolicy.writeUnit' })
    expect(Object.keys((options as { body: object }).body)).not.toContain('syncFrom')
  })
})
