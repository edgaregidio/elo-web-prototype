import {
  CURRENT_PERIOD,
  PREV_PERIOD,
  THREE_MONTHS_AGO_PERIOD,
  TWO_MONTHS_AGO_PERIOD,
  daysAgoIso,
} from '../data/dates'
import { getMultiParam, paginate } from '../utils/pagination'
import { jsonResponse } from '../utils/response'
import type { MockHandler } from './types'

export const analyticsHandlers: MockHandler = ({ method, path, searchParams, db }) => {
  const from = searchParams.get('from') ?? THREE_MONTHS_AGO_PERIOD
  const to = searchParams.get('to') ?? CURRENT_PERIOD
  const estFilter = searchParams.get('establishment')

  // Dashboard summary
  if (method === 'GET' && path === '/dashboard/summary') {
    const establishments = db.establishments
      .filter((e) => !estFilter || e.id === estFilter)
      .map((e, idx) => {
        const estStms = db.statements.filter((s) => s.establishment.id === e.id)
        const baseIssued = [58, 41, 36, 22, 19, 8][idx] ?? 20
        const baseConsumed = [46, 31, 29, 17, 13, 4][idx] ?? 15
        const baseExpired = [5, 4, 3, 2, 2, 2][idx] ?? 2
        return {
          establishment: { id: e.id, name: e.name, city: e.city },
          active: e.active,
          issuedCount: baseIssued,
          consumedCount: baseConsumed,
          quantitativeConsumedCount: e.id === 'est-02' || e.id === 'est-05' ? baseConsumed : 0,
          quantitativeIssuedCount: e.id === 'est-02' || e.id === 'est-05' ? baseIssued : 0,
          expiredCount: baseExpired,
          usageRate: Number((baseConsumed / baseIssued).toFixed(2)),
          exceptionRate: idx === 0 ? 0.04 : idx === 2 ? 0.03 : 0.01,
          lastConsumptionAt: e.active ? daysAgoIso(idx) : daysAgoIso(45),
          statements: estStms.map((s) => ({
            period: s.period,
            status: s.status,
            totalDueCents: s.totalDueCents,
          })),
        }
      })

    return jsonResponse({
      range: { from, to },
      establishments,
      structureFiltered: Boolean(searchParams.get('company') || searchParams.get('salesUnit')),
    })
  }

  // Dashboard series
  if (method === 'GET' && path === '/dashboard/series') {
    return jsonResponse([
      {
        period: THREE_MONTHS_AGO_PERIOD,
        issued: 132,
        consumed: 98,
        expired: 14,
        cancelled: 6,
        consumedValueCents: 1980000,
        quantitativeCount: 22,
      },
      {
        period: TWO_MONTHS_AGO_PERIOD,
        issued: 156,
        consumed: 118,
        expired: 11,
        cancelled: 5,
        consumedValueCents: 2410000,
        quantitativeCount: 28,
      },
      {
        period: PREV_PERIOD,
        issued: 174,
        consumed: 138,
        expired: 9,
        cancelled: 4,
        consumedValueCents: 2840000,
        quantitativeCount: 35,
      },
      {
        period: CURRENT_PERIOD,
        issued: 112,
        consumed: 84,
        expired: 5,
        cancelled: 3,
        consumedValueCents: 1765000,
        quantitativeCount: 19,
      },
    ])
  }

  // Reports: usage
  if (method === 'GET' && path === '/reports/usage') {
    const groupBy = searchParams.get('groupBy') ?? 'period'
    if (groupBy === 'salesUnit') {
      return jsonResponse({
        range: { from, to },
        rows: [
          { groupKey: 'unit-pg-muro-alto', usageRate: 0.81, medianDaysToUse: 3, p90DaysToUse: 11 },
          { groupKey: 'unit-pg-vila', usageRate: 0.74, medianDaysToUse: 4, p90DaysToUse: 14 },
          { groupKey: 'unit-sl-atalaia', usageRate: 0.79, medianDaysToUse: 3, p90DaysToUse: 12 },
          { groupKey: 'unit-gr-borges', usageRate: 0.85, medianDaysToUse: 2, p90DaysToUse: 9 },
        ],
        totals: { usageRate: 0.79, medianDaysToUse: 3, p90DaysToUse: 12 },
      })
    }
    return jsonResponse({
      range: { from, to },
      rows: [
        { groupKey: THREE_MONTHS_AGO_PERIOD, usageRate: 0.74, medianDaysToUse: 4, p90DaysToUse: 14 },
        { groupKey: TWO_MONTHS_AGO_PERIOD, usageRate: 0.76, medianDaysToUse: 3, p90DaysToUse: 13 },
        { groupKey: PREV_PERIOD, usageRate: 0.79, medianDaysToUse: 3, p90DaysToUse: 11 },
        { groupKey: CURRENT_PERIOD, usageRate: 0.75, medianDaysToUse: 2, p90DaysToUse: 9 },
      ],
      totals: { usageRate: 0.76, medianDaysToUse: 3, p90DaysToUse: 12 },
    })
  }

  // Reports: payouts
  if (method === 'GET' && path === '/reports/payouts') {
    const groupBy = searchParams.get('groupBy') ?? 'establishment'
    if (groupBy === 'company') {
      return jsonResponse({
        range: { from, to },
        rows: [
          { groupKey: 'comp-gav-porto', totalDueCents: 2482000 },
          { groupKey: 'comp-gav-salinas', totalDueCents: 558000 },
          { groupKey: 'comp-gav-gramado', totalDueCents: 630000 },
          { groupKey: 'comp-gav-piri', totalDueCents: 176000 },
        ],
        totals: { totalDueCents: 3846000 },
      })
    }
    return jsonResponse({
      range: { from, to },
      rows: [
        { groupKey: 'est-01', totalDueCents: 2110000 },
        { groupKey: 'est-04', totalDueCents: 630000 },
        { groupKey: 'est-03', totalDueCents: 558000 },
        { groupKey: 'est-02', totalDueCents: 372000 },
        { groupKey: 'est-05', totalDueCents: 176000 },
      ],
      totals: { totalDueCents: 3846000 },
    })
  }

  // Reports: ranking
  if (method === 'GET' && path === '/reports/ranking') {
    return jsonResponse({
      range: { from, to },
      rows: [
        { establishment: 'est-01', count: 99, value: 2110000 },
        { establishment: 'est-02', count: 62, value: 744000 },
        { establishment: 'est-03', count: 54, value: 1120000 },
        { establishment: 'est-04', count: 29, value: 1290000 },
        { establishment: 'est-05', count: 21, value: 336000 },
      ],
      totals: { count: 265, value: 5600000 },
    })
  }

  // Reports: by-benefit
  if (method === 'GET' && path === '/reports/by-benefit') {
    const rows = db.benefits.map((b, idx) => {
      const issued = [95, 52, 68, 61, 34, 26][idx] ?? 20
      const consumed = [78, 41, 55, 49, 28, 19][idx] ?? 15
      return {
        benefitId: b.id,
        benefitName: b.name,
        issued,
        consumed,
        quantitativeCount: b.quantitativeReference ? consumed : 0,
      }
    })
    return jsonResponse({
      range: { from, to },
      rows,
      totals: {
        issued: rows.reduce((a, r) => a + r.issued, 0),
        consumed: rows.reduce((a, r) => a + r.consumed, 0),
        quantitativeCount: rows.reduce((a, r) => a + r.quantitativeCount, 0),
      },
    })
  }

  // Reports: aging
  if (method === 'GET' && path === '/reports/aging') {
    return jsonResponse({
      rows: [
        { bucket: '0-30', count: 4, totalDueCents: 2098000 },
        { bucket: '31-60', count: 1, totalDueCents: 372000 },
        { bucket: '60+', count: 1, totalDueCents: 176000 },
      ],
      totals: { count: 6, totalDueCents: 2646000 },
    })
  }

  // Audit
  if (method === 'GET' && path === '/audit') {
    const entities = getMultiParam(searchParams, 'entity')
    const actions = getMultiParam(searchParams, 'action')
    const entityId = searchParams.get('entityId')
    const items = db.auditEntries.filter((a) => {
      if (entities.length > 0 && !entities.includes(a.entity)) return false
      if (actions.length > 0 && !actions.includes(a.action)) return false
      if (entityId && a.entityId !== entityId) return false
      return true
    })
    return jsonResponse(paginate(items, searchParams))
  }

  // Security events
  if (method === 'GET' && path === '/security-events') {
    const type = searchParams.get('type')
    const voucherId = searchParams.get('voucherId')
    const establishmentId = searchParams.get('establishmentId')
    const items = db.securityEvents.filter((s) => {
      if (type && s.type !== type) return false
      if (voucherId && s.voucherId !== voucherId) return false
      if (establishmentId && s.establishmentId !== establishmentId) return false
      return true
    })
    return jsonResponse(paginate(items, searchParams))
  }

  return null
}
