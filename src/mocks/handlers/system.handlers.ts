import type { NotificationChannel } from '../../features/notifications/types/notification.types'
import type { ReplayJob, TseReplayResource } from '../../features/sync-ops/types/sync-ops.types'
import type { WriteSyncPolicyBody } from '../../features/sync-policy/types/sync-policy.types'
import { daysFromNowIso } from '../data/dates'
import { INITIAL_REPLAY_CONTEXT, buildSyncConfigStatus } from '../data/sync.data'
import { matchesSearch, paginate, parseBooleanParam } from '../utils/pagination'
import {
  blobResponse,
  createMockPdfBlob,
  errorResponse,
  jsonResponse,
  parseJsonBody,
} from '../utils/response'
import type { MockHandler } from './types'

export const systemHandlers: MockHandler = async ({ method, path, searchParams, init, db }) => {
  // Health
  if (method === 'GET' && path === '/health') {
    return jsonResponse({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: 86400,
      checks: { database: 'ok', storage: 'ok', mock: 'ok' },
    })
  }

  // Mock storage presigned GET/PUT
  const storageMatch = path.match(/^\/__mock-storage__\/(.+)$/)
  if (storageMatch) {
    const key = storageMatch[1]
    if (method === 'PUT') {
      db.uploadedFiles[key] = { contentType: 'application/octet-stream', size: 1024 }
      return new Response(null, { status: 200 })
    }
    if (method === 'GET') {
      return blobResponse(
        createMockPdfBlob('Arquivo Anexo (Mock)', [key]),
        'application/pdf',
        key.split('/').pop() ?? 'anexo.pdf',
      )
    }
  }

  // Uploads presign
  if (method === 'POST' && (path === '/uploads/presign' || path === '/uploads/avatar/presign')) {
    const body = await parseJsonBody<{ kind?: string; statementId?: string }>(init)
    const prefix =
      path === '/uploads/avatar/presign'
        ? 'avatars'
        : body.kind === 'STATEMENT_ATTACHMENT'
          ? `statements/${body.statementId ?? 'general'}`
          : 'exceptions'
    const key = `${prefix}/mock-${++db.nextId}.pdf`
    return jsonResponse({
      key,
      url: `/__mock-storage__/${key}`,
      expiresAt: daysFromNowIso(1),
    })
  }

  // Notifications
  if (method === 'GET' && path === '/notifications/preferences') {
    return jsonResponse({ items: db.notificationPreferences })
  }
  if (method === 'PUT' && path === '/notifications/preferences') {
    const body = await parseJsonBody<{
      items?: Array<{ type: string; channel: NotificationChannel; enabled: boolean }>
    }>(init)
    for (const upd of body.items ?? []) {
      const existing = db.notificationPreferences.find(
        (p) => p.type === upd.type && p.channel === upd.channel,
      )
      if (existing && !existing.locked) {
        existing.enabled = upd.enabled
      }
    }
    return jsonResponse({ items: db.notificationPreferences })
  }
  if (method === 'POST' && path === '/notifications/read-all') {
    const now = new Date().toISOString()
    let updated = 0
    for (const n of db.notifications) {
      if (!n.readAt) {
        n.readAt = now
        updated++
      }
    }
    return jsonResponse({ updated })
  }
  const notifReadMatch = path.match(/^\/notifications\/([^/]+)\/read$/)
  if (method === 'PATCH' && notifReadMatch) {
    const id = decodeURIComponent(notifReadMatch[1])
    const item = db.notifications.find((n) => n.id === id)
    if (!item) return errorResponse(404, 'Notificação não encontrada')
    item.readAt = new Date().toISOString()
    return jsonResponse(item)
  }
  if (method === 'GET' && path === '/notifications') {
    const unread = parseBooleanParam(searchParams.get('unread'))
    const type = searchParams.get('type')
    const filtered = db.notifications.filter((n) => {
      if (unread === true && n.readAt !== null) return false
      if (unread === false && n.readAt === null) return false
      if (type && n.type !== type) return false
      return true
    })
    const unreadCount = db.notifications.filter((n) => !n.readAt).length
    return jsonResponse({ ...paginate(filtered, searchParams), unreadCount })
  }

  // Sync config
  if (method === 'GET' && path === '/sync-config') {
    return jsonResponse(db.syncConfig)
  }
  if (method === 'PATCH' && path === '/sync-config') {
    const body = await parseJsonBody<{
      tenants: string[]
      units: string[]
      partners: string[]
      giftTypes: Record<string, string[]>
      draftRevision: number
    }>(init)
    const now = new Date().toISOString()
    db.syncConfig = {
      ...db.syncConfig,
      draft: {
        tenants: body.tenants,
        units: body.units,
        partners: body.partners,
        giftTypes: body.giftTypes,
        revision: (body.draftRevision ?? 0) + 1,
        updatedBy: 'Edgar Silva (Admin GAV)',
        updatedAt: now,
      },
      draftDiffersFromPublished: true,
    }
    return jsonResponse(db.syncConfig)
  }
  if (method === 'POST' && path === '/sync-config/process') {
    const now = new Date().toISOString()
    const nextVersion = (db.syncConfig.published?.version ?? 0) + 1
    const draft = db.syncConfig.draft
    if (draft) {
      db.syncConfig = {
        ...db.syncConfig,
        published: {
          version: nextVersion,
          filter: {
            tenants: draft.tenants,
            units: draft.units,
            partners: draft.partners,
            giftTypes: draft.giftTypes,
          },
          publishedBy: 'Edgar Silva (Admin GAV)',
          publishedAt: now,
          draftRevision: draft.revision,
        },
        draftDiffersFromPublished: false,
        push: {
          status: 'CONFIRMED',
          version: nextVersion,
          requestedAt: now,
          acceptedAt: now,
          error: null,
          backfillJobs: [],
        },
      }
    }
    return jsonResponse(db.syncConfig, 202)
  }
  if (method === 'GET' && path === '/sync-config/status') {
    return jsonResponse(buildSyncConfigStatus(db.syncConfig))
  }
  const syncOptMatch = path.match(/^\/sync-config\/options\/(tenants|units|partners|gift-types)$/)
  if (method === 'GET' && syncOptMatch) {
    const dim = syncOptMatch[1]
    const search = searchParams.get('search')
    if (dim === 'tenants') {
      const items = db.companies
        .map((c) => ({
          tseId: c.tseId ?? '101',
          name: c.name,
          acronym: c.acronym,
          orphaned: false,
        }))
        .filter((o) => matchesSearch(search, [o.name, o.tseId, o.acronym]))
      return jsonResponse(paginate(items, searchParams, 100))
    }
    if (dim === 'units') {
      const items = db.units
        .map((u) => {
          const comp = db.companies.find((c) => c.id === u.companyId)
          return {
            tseId: u.tseId ?? '1001',
            name: u.name,
            tenantTseId: comp?.tseId ?? '101',
            tenantName: comp?.name ?? null,
            orphaned: false,
          }
        })
        .filter((o) => matchesSearch(search, [o.name, o.tseId, o.tenantName]))
      return jsonResponse(paginate(items, searchParams, 100))
    }
    if (dim === 'partners') {
      const items = db.establishments
        .map((e, i) => ({
          tseId: String(501 + i),
          name: e.name,
          orphaned: false,
        }))
        .filter((o) => matchesSearch(search, [o.name, o.tseId]))
      return jsonResponse(paginate(items, searchParams, 100))
    }
    const items = db.benefits
      .map((b, i) => ({
        tseId: String(9001 + i),
        name: b.name,
        partnerTseId: '501',
        partnerName: b.establishment?.name ?? null,
        orphaned: false,
      }))
      .filter((o) => matchesSearch(search, [o.name, o.tseId, o.partnerName]))
    return jsonResponse(paginate(items, searchParams, 100))
  }

  // Sync ops (replay)
  if (method === 'GET' && path === '/sync-ops/replay/context') {
    return jsonResponse(INITIAL_REPLAY_CONTEXT)
  }
  if (method === 'POST' && path === '/sync-ops/replay') {
    const body = await parseJsonBody<{
      resource: TseReplayResource
      keys: string[]
      reason: string
    }>(init)
    const jobId = `job-${++db.nextId}`
    const now = new Date().toISOString()
    const count = body.keys?.length ?? 0
    const job: ReplayJob = {
      jobId,
      resource: body.resource,
      status: 'succeeded',
      estimated: count,
      total: count,
      processed: count,
      emitted: count,
      skipped: 0,
      terminal: true,
      startedAt: now,
      finishedAt: now,
      error: null,
    }
    db.replayJobs[jobId] = job
    return jsonResponse(
      { jobId, resource: body.resource, requested: count, estimated: count },
      202,
    )
  }
  const replayJobMatch = path.match(/^\/sync-ops\/replay\/([^/]+)$/)
  if (method === 'GET' && replayJobMatch) {
    const jobId = decodeURIComponent(replayJobMatch[1])
    const job = db.replayJobs[jobId]
    if (!job) return errorResponse(404, 'Job não encontrado')
    return jsonResponse(job)
  }

  // Sync policy
  if (method === 'GET' && path === '/sync-policy/status') {
    return jsonResponse({
      ...db.syncPolicyStatus,
      remote: { ...db.syncPolicyStatus.remote, readAt: new Date().toISOString() },
    })
  }
  const compPolicyMatch = path.match(/^\/companies\/([^/]+)\/sync-policy$/)
  if (method === 'PUT' && compPolicyMatch) {
    const id = decodeURIComponent(compPolicyMatch[1])
    const comp = db.companies.find((c) => c.id === id)
    if (!comp) return errorResponse(404, 'Empresa não encontrada')
    const body = await parseJsonBody<WriteSyncPolicyBody>(init)
    const now = new Date().toISOString()
    comp.policy = {
      status: body.status,
      syncVouchers: body.syncVouchers,
      sendIssuedEmail: body.sendIssuedEmail,
      syncFrom: body.syncFrom ?? comp.policy.syncFrom,
    }
    comp.policyRow = { ...comp.policy, updatedAt: now }
    const nextVersion = (db.syncPolicyStatus.push.version ?? 12) + 1
    db.syncPolicyStatus.push.version = nextVersion
    db.syncPolicyStatus.remote.version = nextVersion
    return jsonResponse({ version: nextVersion })
  }
  const unitPolicyMatch = path.match(/^\/units\/([^/]+)\/sync-policy$/)
  if (method === 'PUT' && unitPolicyMatch) {
    const id = decodeURIComponent(unitPolicyMatch[1])
    const unit = db.units.find((u) => u.id === id)
    if (!unit) return errorResponse(404, 'Unidade não encontrada')
    const body = await parseJsonBody<WriteSyncPolicyBody>(init)
    const now = new Date().toISOString()
    unit.policy = {
      status: body.status,
      syncVouchers: body.syncVouchers,
      sendIssuedEmail: body.sendIssuedEmail,
      syncFrom: body.syncFrom ?? unit.policy.syncFrom,
    }
    unit.policyRow = { ...unit.policy, updatedAt: now }
    const nextVersion = (db.syncPolicyStatus.push.version ?? 12) + 1
    db.syncPolicyStatus.push.version = nextVersion
    db.syncPolicyStatus.remote.version = nextVersion
    return jsonResponse({ version: nextVersion })
  }

  return null
}
