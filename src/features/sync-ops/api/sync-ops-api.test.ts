import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { UnreadableResponseError } from '../../../lib/api/api-error'
import { getReplayContext, getReplayJob, requestReplay } from './sync-ops-api'

vi.mock('../../../lib/api/api-client', () => ({
  apiRequest: vi.fn(),
}))

const JOB_ID = '5d1f5a0e-2b8c-4f7a-9a3e-0c6b8e2d4f10'

describe('sync-ops-api (PP-344)', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('lê o contexto com a operação própria', async () => {
    const context = {
      resources: [{ value: 'gift', label: 'Brindes' }],
      maxKeys: 500,
      reasonMinLength: 10,
      reasonMaxLength: 500,
      emailFlags: { voucherIssuedEmail: true, voucherCancelledEmail: false },
      issuedEmailTargets: [],
    }
    vi.mocked(apiRequest).mockResolvedValue(context)

    await expect(getReplayContext()).resolves.toEqual(context)
    expect(apiRequest).toHaveBeenCalledWith('/sync-ops/replay/context', {
      op: 'syncOps.replayContext',
    })
  })

  it('pede o reenvio com o corpo exato, sem from, e sem o aviso global de API fora do ar', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      jobId: JOB_ID,
      resource: 'gift',
      requested: 2,
      estimated: 1,
    })

    await requestReplay({ resource: 'gift', keys: ['10', '20'], reason: 'motivo válido aqui' })

    expect(apiRequest).toHaveBeenCalledWith('/sync-ops/replay', {
      op: 'syncOps.replay',
      method: 'POST',
      body: { resource: 'gift', keys: ['10', '20'], reason: 'motivo válido aqui' },
      skipHealthNotification: true,
    })
  })

  it('consulta o andamento pelo jobId', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      jobId: JOB_ID,
      resource: 'gift',
      status: 'running',
      estimated: 2,
      total: null,
      processed: 0,
      emitted: 0,
      skipped: 0,
      terminal: false,
      startedAt: '2026-10-08T12:00:00.000Z',
      finishedAt: null,
      error: null,
    })

    await getReplayJob(JOB_ID)

    expect(apiRequest).toHaveBeenCalledWith(`/sync-ops/replay/${JOB_ID}`, {
      op: 'syncOps.replayJob',
      skipHealthNotification: true,
    })
  })

  it('uma resposta fora do formato é ilegível, não um aceite', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ estimated: 1 })
    await expect(
      requestReplay({ resource: 'gift', keys: ['1'], reason: 'motivo válido aqui' }),
    ).rejects.toBeInstanceOf(UnreadableResponseError)

    vi.mocked(apiRequest).mockResolvedValue({ jobId: JOB_ID, status: 'paused' })
    await expect(getReplayJob(JOB_ID)).rejects.toBeInstanceOf(UnreadableResponseError)

    vi.mocked(apiRequest).mockResolvedValue(undefined)
    await expect(getReplayContext()).rejects.toBeInstanceOf(UnreadableResponseError)
  })
})
