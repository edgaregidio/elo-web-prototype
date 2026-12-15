import type { AccountEntry, AccountSummary } from '../../features/account/types/account.types'
import type { ExceptionDecision } from '../../features/exceptions/api/exceptions-api'
import type {
  StatementStatus,
  StatementTransitionAction,
} from '../../features/statements/types/statement.types'
import { CURRENT_PERIOD, daysFromNowIso } from '../data/dates'
import { toStatementListItem } from '../data/statements.data'
import {
  getMultiParam,
  matchesSearch,
  paginate,
  sortItems,
} from '../utils/pagination'
import {
  blobResponse,
  createMockPdfBlob,
  errorResponse,
  jsonResponse,
  parseJsonBody,
} from '../utils/response'
import type { MockHandler } from './types'

const ACTION_TO_STATUS: Record<StatementTransitionAction, StatementStatus> = {
  SUBMIT: 'SUBMITTED',
  START_REVIEW: 'IN_REVIEW',
  APPROVE: 'APPROVED',
  REJECT: 'REJECTED',
  MARK_PAID: 'PAID',
}

export const financeHandlers: MockHandler = async ({
  method,
  path,
  searchParams,
  init,
  db,
  currentUserId,
}) => {
  // Batch statement transitions
  if (method === 'POST' && path === '/statements/transitions') {
    const body = await parseJsonBody<{
      statementIds?: string[]
      action: StatementTransitionAction
      reason?: string
    }>(init)
    const nextStatus = ACTION_TO_STATUS[body.action]
    const now = new Date().toISOString()
    const items = (body.statementIds ?? []).map((statementId) => {
      const stm = db.statements.find((s) => s.id === statementId)
      if (!stm) {
        return {
          statementId,
          outcome: 'REFUSED' as const,
          status: 404,
          message: 'Extrato não encontrado',
        }
      }
      stm.status = nextStatus
      stm.statusChangedAt = now
      if (body.action === 'REJECT') {
        stm.reason = body.reason ?? null
        stm.rejectionReason = body.reason ?? null
      }
      return { statementId, outcome: 'APPLIED' as const }
    })
    const applied = items.filter((i) => i.outcome === 'APPLIED').length
    return jsonResponse({ items, applied, refused: items.length - applied })
  }

  // List statements
  if (method === 'GET' && path === '/statements') {
    const establishment = searchParams.get('establishment')
    const company = searchParams.get('company')
    const salesUnits = getMultiParam(searchParams, 'salesUnit')
    const period = searchParams.get('period')
    const periodFrom = searchParams.get('periodFrom')
    const periodTo = searchParams.get('periodTo')
    const statuses = getMultiParam(searchParams, 'status')

    let items = db.statements.filter((s) => {
      if (establishment && s.establishment.id !== establishment) return false
      if (company && s.company?.id !== company) return false
      if (salesUnits.length > 0 && (!s.salesUnit?.id || !salesUnits.includes(s.salesUnit.id))) {
        return false
      }
      if (period && s.period !== period) return false
      if (periodFrom && s.period < periodFrom) return false
      if (periodTo && s.period > periodTo) return false
      if (statuses.length > 0 && !statuses.includes(s.status)) return false
      return true
    })

    items = sortItems(items, searchParams.get('sort'), {
      period: (s) => s.period,
      status: (s) => s.status,
      totalDueCents: (s) => s.totalDueCents,
      statusChangedAt: (s) => s.statusChangedAt,
    })

    const page = paginate(items.map(toStatementListItem), searchParams)
    if (searchParams.get('withTotals') === 'true') {
      return jsonResponse({
        ...page,
        totals: {
          count: items.length,
          consumedCount: items.reduce((a, s) => a + s.consumedCount, 0),
          issuedCount: items.reduce((a, s) => a + s.consumedCount + 4, 0),
          expiredCount: 3,
          sumCents: items.reduce((a, s) => a + s.totalDueCents, 0),
          consumedTotalCents: items.reduce((a, s) => a + s.consumedTotalCents, 0),
          exceptionsTotalCents: items.reduce((a, s) => a + s.exceptionsTotalCents, 0),
        },
      })
    }
    return jsonResponse(page)
  }

  // Statement export
  const stmExportMatch = path.match(/^\/statements\/([^/]+)\/export$/)
  if (method === 'GET' && stmExportMatch) {
    const id = decodeURIComponent(stmExportMatch[1])
    const format = searchParams.get('format') === 'xlsx' ? 'xlsx' : 'pdf'
    const stm = db.statements.find((s) => s.id === id)
    if (!stm) return errorResponse(404, 'Extrato não encontrado')
    if (format === 'xlsx') {
      return blobResponse(
        `Extrato,Periodo,Estabelecimento,TotalCentavos\n${stm.id},${stm.period},"${stm.establishment.name}",${stm.totalDueCents}\n`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        `extrato-${stm.period}-${stm.id}.xlsx`,
      )
    }
    return blobResponse(
      createMockPdfBlob(`Extrato ${stm.period}`, [stm.establishment.name]),
      'application/pdf',
      `extrato-${stm.period}-${stm.id}.pdf`,
    )
  }

  // Statement attachment
  const stmAttachMatch = path.match(/^\/statements\/([^/]+)\/attachment$/)
  if (stmAttachMatch) {
    const id = decodeURIComponent(stmAttachMatch[1])
    const stm = db.statements.find((s) => s.id === id)
    if (!stm) return errorResponse(404, 'Extrato não encontrado')
    if (method === 'POST') {
      const body = await parseJsonBody<{ key: string }>(init)
      const actor = db.users.find((u) => u.id === currentUserId) ?? db.users[0]
      stm.attachment = {
        key: body.key,
        status: 'PRESENT',
        present: true,
        url: `/__mock-storage__/${body.key}`,
        expiresAt: daysFromNowIso(1),
        attachedBy: {
          id: actor.id,
          name: actor.name,
          origin: actor.establishmentId ? 'PARTNER' : 'CENTRAL',
        },
        attachedAt: new Date().toISOString(),
      }
      stm.hasAttachment = true
      return jsonResponse(stm)
    }
    if (method === 'DELETE') {
      stm.attachment = null
      stm.hasAttachment = false
      if (stm.status === 'SUBMITTED') stm.status = 'PENDING_ATTACHMENT'
      return jsonResponse(stm)
    }
  }

  // Single statement get & transition
  const stmMatch = path.match(/^\/statements\/([^/]+)$/)
  if (stmMatch) {
    const id = decodeURIComponent(stmMatch[1])
    const stm = db.statements.find((s) => s.id === id)
    if (!stm) return errorResponse(404, 'Extrato não encontrado')
    if (method === 'GET') return jsonResponse(stm)
    if (method === 'PATCH') {
      const body = await parseJsonBody<{
        action: StatementTransitionAction
        reason?: string
      }>(init)
      stm.status = ACTION_TO_STATUS[body.action] ?? stm.status
      stm.statusChangedAt = new Date().toISOString()
      if (body.action === 'REJECT') {
        stm.reason = body.reason ?? null
        stm.rejectionReason = body.reason ?? null
      }
      return jsonResponse(stm)
    }
  }

  // Statement windows
  if (method === 'GET' && path === '/statement-windows') {
    const search = searchParams.get('search')
    const situation = searchParams.get('situation')
    const closingDay = searchParams.get('closingDay')
    const items = db.statementWindows.filter((w) => {
      if (!matchesSearch(search, [w.name, w.billingCompany?.name])) return false
      if (situation && w.situation !== situation) return false
      if (closingDay === 'last' && w.statementClosingDay !== null) return false
      if (closingDay && closingDay !== 'last' && String(w.statementClosingDay) !== closingDay) {
        return false
      }
      return true
    })
    return jsonResponse(paginate(items, searchParams))
  }

  const winHistoryMatch = path.match(/^\/statement-windows\/([^/]+)\/history$/)
  if (method === 'GET' && winHistoryMatch) {
    const estId = decodeURIComponent(winHistoryMatch[1])
    return jsonResponse(paginate(db.statementWindowHistory[estId] ?? [], searchParams))
  }

  const winMatch = path.match(/^\/statement-windows\/([^/]+)$/)
  if (method === 'PATCH' && winMatch) {
    const estId = decodeURIComponent(winMatch[1])
    const win = db.statementWindows.find((w) => w.establishmentId === estId)
    if (!win) return errorResponse(404, 'Janela não encontrada')
    const body = await parseJsonBody<{ statementClosingDay: number | null }>(init)
    const prev = win.statementClosingDay
    win.pendingClosingDay = body.statementClosingDay
    win.effectiveFrom = `${CURRENT_PERIOD}-28`
    db.statementWindowHistory[estId] = [
      {
        changedAt: new Date().toISOString(),
        changedBy: { id: currentUserId ?? 'usr-admin-01', name: 'Edgar Silva (Admin GAV)' },
        change: 'SCHEDULED',
        from: prev,
        to: body.statementClosingDay,
        effectiveFrom: win.effectiveFrom,
        earlyClose: null,
      },
      ...(db.statementWindowHistory[estId] ?? []),
    ]
    return jsonResponse(win)
  }

  // Partner account summary, entries, adjustment, export
  const accExportMatch = path.match(/^\/establishments\/([^/]+)\/account\/export$/)
  if (method === 'GET' && accExportMatch) {
    const estId = decodeURIComponent(accExportMatch[1])
    const format = searchParams.get('format') === 'xlsx' ? 'xlsx' : 'pdf'
    if (format === 'xlsx') {
      return blobResponse(
        `Estabelecimento,Tipo,ValorCentavos\n${estId},VOUCHER_CONSUMED,20000\n`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        `conta-${estId}.xlsx`,
      )
    }
    return blobResponse(
      createMockPdfBlob(`Conta do Parceiro ${estId}`, ['Extrato financeiro (Mock)']),
      'application/pdf',
      `conta-${estId}.pdf`,
    )
  }

  const accEntriesMatch = path.match(/^\/establishments\/([^/]+)\/account\/entries$/)
  if (accEntriesMatch) {
    const estId = decodeURIComponent(accEntriesMatch[1])
    const allEntries = db.accountEntries[estId] ?? []
    if (method === 'GET') {
      const period = searchParams.get('period')
      const kind = searchParams.get('kind')
      const direction = searchParams.get('direction')
      const filtered = allEntries.filter((e) => {
        if (period && e.period !== period) return false
        if (kind && e.kind !== kind) return false
        if (direction && e.direction !== direction) return false
        return true
      })
      return jsonResponse(paginate(filtered, searchParams))
    }
    if (method === 'POST') {
      const body = await parseJsonBody<{
        direction: 'CREDIT' | 'DEBIT'
        amountCents: number
        note: string
        occurredAt?: string
        period?: string
      }>(init)
      const created: AccountEntry = {
        id: `acc-${++db.nextId}`,
        occurredAt: body.occurredAt ?? new Date().toISOString(),
        period: body.period ?? CURRENT_PERIOD,
        direction: body.direction,
        kind: 'MANUAL_ADJUSTMENT',
        amountCents: body.amountCents,
        quantity: 0,
        quantitative: false,
        note: body.note,
        createdByUserId: currentUserId ?? 'usr-admin-01',
        voucher: null,
        exception: null,
        statement: null,
      }
      db.accountEntries[estId] = [created, ...allEntries]
      return jsonResponse(created, 201)
    }
  }

  const accSummaryMatch = path.match(/^\/establishments\/([^/]+)\/account$/)
  if (method === 'GET' && accSummaryMatch) {
    const estId = decodeURIComponent(accSummaryMatch[1])
    const period = searchParams.get('period') ?? CURRENT_PERIOD
    const entries = db.accountEntries[estId] ?? []
    const periodEntries = entries.filter((e) => e.period === period)
    const creditsCents = periodEntries
      .filter((e) => e.direction === 'CREDIT')
      .reduce((a, e) => a + e.amountCents, 0)
    const debitsCents = periodEntries
      .filter((e) => e.direction === 'DEBIT')
      .reduce((a, e) => a + e.amountCents, 0)
    const summary: AccountSummary = {
      establishmentId: estId,
      period,
      asOf: new Date().toISOString(),
      scoped: false,
      currentBalanceCents: 1260000 + creditsCents - debitsCents,
      openingBalanceCents: 1260000,
      creditsCents,
      debitsCents,
      closingBalanceCents: 1260000 + creditsCents - debitsCents,
      creditCount: periodEntries.filter((e) => e.direction === 'CREDIT').length,
      debitCount: periodEntries.filter((e) => e.direction === 'DEBIT').length,
      quantitativeCount: periodEntries.filter((e) => e.quantitative).length,
    }
    return jsonResponse(summary)
  }

  // Exceptions
  if (method === 'GET' && path === '/exceptions') {
    const establishment = searchParams.get('establishment')
    const statuses = getMultiParam(searchParams, 'status')
    const period = searchParams.get('period')
    const items = db.exceptions.filter((ex) => {
      if (establishment && ex.establishment.id !== establishment) return false
      if (statuses.length > 0 && !statuses.includes(ex.status)) return false
      if (period && ex.period !== period) return false
      return true
    })
    return jsonResponse(paginate(items, searchParams))
  }

  const excMatch = path.match(/^\/exceptions\/([^/]+)$/)
  if (excMatch) {
    const id = decodeURIComponent(excMatch[1])
    const exc = db.exceptions.find((e) => e.id === id)
    if (!exc) return errorResponse(404, 'Exceção não encontrada')
    if (method === 'GET') {
      return jsonResponse({
        ...exc,
        attachments: exc.attachmentKeys.map((key) => ({
          key,
          status: 'PRESENT',
          present: true,
          viewUrl: `/__mock-storage__/${key}`,
        })),
      })
    }
    if (method === 'PATCH') {
      const body = await parseJsonBody<{
        decision: ExceptionDecision
        valueSettledCents?: number
        reason?: string
      }>(init)
      exc.status = body.decision
      exc.decision = body.decision
      exc.valueSettledCents =
        body.decision === 'REJECTED'
          ? 0
          : (body.valueSettledCents ?? exc.valueClaimedCents)
      exc.reason = body.reason
      exc.adjudicatedByUser = { id: currentUserId ?? 'usr-admin-01', name: 'Edgar Silva (Admin GAV)' }
      exc.adjudicatedAt = new Date().toISOString()
      return jsonResponse({ exception: exc })
    }
  }

  return null
}
