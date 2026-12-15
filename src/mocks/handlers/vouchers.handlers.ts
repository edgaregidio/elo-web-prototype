import type { ReadVoucherResult } from '../../features/validation/types/validation.types'
import type { IssueVoucherInput } from '../../features/vouchers/api/vouchers-api'
import type { Voucher } from '../../features/vouchers/types/voucher.types'
import { CURRENT_PERIOD, daysFromNowIso } from '../data/dates'
import {
  buildVoucherNotifications,
  buildVoucherTimeline,
  buildVoucherTseInfo,
  buildVoucherValidations,
} from '../data/vouchers.data'
import {
  getMultiParam,
  matchesSearch,
  paginate,
  parseBooleanParam,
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

function filterVouchers(vouchers: Voucher[], searchParams: URLSearchParams): Voucher[] {
  const search = searchParams.get('search')
  const establishment = searchParams.get('establishment')
  const company = searchParams.get('company')
  const salesUnits = getMultiParam(searchParams, 'salesUnit')
  const statuses = getMultiParam(searchParams, 'status')
  const beneficiaryKind = searchParams.get('beneficiaryKind')
  const quantitative = parseBooleanParam(searchParams.get('quantitative'))
  const period = searchParams.get('period')
  const issuedFrom = searchParams.get('issuedFrom')
  const issuedTo = searchParams.get('issuedTo')
  const consumedFrom = searchParams.get('consumedFrom')
  const consumedTo = searchParams.get('consumedTo')

  return vouchers.filter((v) => {
    if (
      !matchesSearch(search, [
        v.code,
        v.beneficiary?.name,
        v.beneficiaryName,
        v.benefit?.name,
        v.benefitName,
        v.establishment?.name,
        v.establishmentName,
      ])
    ) {
      return false
    }
    if (establishment && v.establishment?.id !== establishment && v.establishmentId !== establishment) {
      return false
    }
    if (company && v.issuerCompany?.id !== company) return false
    if (salesUnits.length > 0 && (!v.salesUnit?.id || !salesUnits.includes(v.salesUnit.id))) {
      return false
    }
    if (statuses.length > 0 && !statuses.includes(v.status)) return false
    if (beneficiaryKind && v.beneficiaryKind !== beneficiaryKind) return false
    if (quantitative !== null && Boolean(v.quantitativeReference) !== quantitative) return false
    if (period) {
      const voucherPeriod = v.consumedPeriod ?? v.issuedAt.slice(0, 7)
      if (voucherPeriod !== period) return false
    }
    if (issuedFrom && v.issuedAt < issuedFrom) return false
    if (issuedTo && v.issuedAt > `${issuedTo}T23:59:59.999Z`) return false
    if (consumedFrom && (!v.consumedAt || v.consumedAt < consumedFrom)) return false
    if (consumedTo && (!v.consumedAt || v.consumedAt > `${consumedTo}T23:59:59.999Z`)) return false
    return true
  })
}

export const vouchersHandlers: MockHandler = async ({
  method,
  path,
  searchParams,
  init,
  db,
  currentUserId,
}) => {
  // Export vouchers
  if (method === 'GET' && path === '/vouchers/export') {
    const format = searchParams.get('format') === 'xlsx' ? 'xlsx' : 'pdf'
    const filtered = filterVouchers(db.vouchers, searchParams)
    if (format === 'xlsx') {
      const csv = [
        'Codigo,Status,Beneficiario,Beneficio,Parceiro,ValorCentavos',
        ...filtered.map(
          (v) =>
            `${v.code ?? v.id},${v.status},"${v.beneficiary?.name ?? ''}","${v.benefit?.name ?? ''}","${v.establishment?.name ?? ''}",${v.valueSnapshotCents}`,
        ),
      ].join('\n')
      return blobResponse(
        csv,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'vouchers-mock.xlsx',
      )
    }
    return blobResponse(
      createMockPdfBlob('Relatorio de Vouchers (Mock)', [`Total: ${filtered.length}`]),
      'application/pdf',
      'vouchers-mock.pdf',
    )
  }

  // List & issue vouchers
  if (method === 'GET' && path === '/vouchers') {
    let items = filterVouchers(db.vouchers, searchParams)
    items = sortItems(items, searchParams.get('sort'), {
      issuedAt: (v) => v.issuedAt,
      consumedAt: (v) => v.consumedAt,
      expiresAt: (v) => v.expiresAt,
      valueSnapshotCents: (v) => v.valueSnapshotCents,
      status: (v) => v.status,
      code: (v) => v.code ?? v.id,
    })
    const page = paginate(items, searchParams)
    if (searchParams.get('withTotals') === 'true') {
      const sumCents = items.reduce(
        (acc, v) => acc + (v.quantitativeReference ? 0 : v.valueSnapshotCents),
        0,
      )
      const quantitativeCount = items.filter((v) => v.quantitativeReference).length
      return jsonResponse({
        ...page,
        totals: {
          count: items.length,
          sumCents,
          quantitativeCount,
        },
      })
    }
    return jsonResponse(page)
  }

  if (method === 'POST' && path === '/vouchers') {
    const body = await parseJsonBody<IssueVoucherInput>(init)
    const ben = db.beneficiaries.find((b) => b.id === body.beneficiaryId) ?? db.beneficiaries[0]
    const benefit = db.benefits.find((b) => b.id === body.benefitId) ?? db.benefits[0]
    const est = db.establishments.find((e) => e.id === benefit.establishment?.id) ?? db.establishments[0]
    const company =
      db.companies.find((c) => c.id === body.issuerCompanyId) ?? db.companies[0]
    const unit =
      db.units.find((u) => u.id === body.salesUnitId) ??
      db.units.find((u) => u.companyId === company.id) ??
      db.units[0]
    const num = ++db.nextId
    const code = `GAV-${Math.floor(1000 + Math.random() * 9000)}-${num}M`
    const now = new Date().toISOString()
    const valueCents = body.valueCents ?? benefit.valueOptionsCents?.[0] ?? 20000

    const created: Voucher = {
      id: `vch-${num}`,
      code,
      status: 'AVAILABLE',
      origin: body.origin ?? 'INTERNAL',
      benefit: {
        id: benefit.id,
        name: benefit.name,
        valueOptionsCents: benefit.valueOptionsCents,
        valueTierCents: benefit.valueTierCents,
        quantitativeReference: benefit.quantitativeReference,
      },
      beneficiary: { id: ben.id, name: ben.name, email: ben.email },
      establishment: { id: est.id, name: est.name, city: est.city },
      valueSnapshotCents: valueCents,
      issuerCompany: { id: company.id, name: company.name },
      salesUnit: unit ? { id: unit.id, name: unit.name } : null,
      consumedPeriod: null,
      issuedAt: now,
      expiresAt: daysFromNowIso(benefit.defaultValidityDays ?? 30),
      validatedAt: null,
      consumedAt: null,
      qrKid: 'kid-2026-01',
      beneficiaryKind: ben.kind,
      quantitativeReferenceSnapshot: Boolean(benefit.quantitativeReference),
      quantitativeReference: Boolean(benefit.quantitativeReference),
      showsValue: !benefit.quantitativeReference,
      beneficiaryTseId: null,
      benefitName: benefit.name,
      beneficiaryName: ben.name,
      establishmentName: est.name,
      establishmentId: est.id,
      replaces: null,
      cancellation: null,
      issueJustification: body.justification ?? null,
    }

    if (body.replaceVoucherId) {
      const old = db.vouchers.find((v) => v.id === body.replaceVoucherId)
      if (old) {
        old.status = 'CANCELLED'
        old.cancellation = {
          reason: 'ELO_REPLACED',
          at: now,
          byUserId: currentUserId ?? 'usr-admin-01',
          replacedBy: { id: created.id, code },
          justification: body.justification ?? 'Substituído por novo voucher',
        }
        created.replaces = { id: old.id, code: old.code ?? old.id }
      }
    }

    db.vouchers.unshift(created)
    return jsonResponse(created, 201)
  }

  // Active vouchers for beneficiary
  const activeBeneficiaryMatch = path.match(/^\/beneficiaries\/([^/]+)\/active-vouchers$/)
  if (method === 'GET' && activeBeneficiaryMatch) {
    const beneficiaryId = decodeURIComponent(activeBeneficiaryMatch[1])
    const active = db.vouchers
      .filter(
        (v) =>
          v.beneficiary?.id === beneficiaryId &&
          (v.status === 'ISSUED' || v.status === 'AVAILABLE' || v.status === 'VALIDATED'),
      )
      .map((v) => ({
        id: v.id,
        code: v.code ?? v.id,
        status: v.status,
        benefit: { id: v.benefit?.id ?? 'ben-01', name: v.benefit?.name ?? 'Benefício' },
        establishment: v.establishment
          ? { id: v.establishment.id, name: v.establishment.name }
          : null,
        issuedAt: v.issuedAt,
        expiresAt: v.expiresAt,
      }))
    return jsonResponse({ active, justificationRequired: active.length > 0 })
  }

  // Voucher sub-resources
  const subMatch = path.match(
    /^\/vouchers\/([^/]+)\/(timeline|notifications|validations|tse|cancel|send-email|pdf)$/,
  )
  if (subMatch) {
    const idOrCode = decodeURIComponent(subMatch[1])
    const sub = subMatch[2]
    const voucher = db.vouchers.find((v) => v.id === idOrCode || v.code === idOrCode)
    if (!voucher) return errorResponse(404, 'Voucher não encontrado')

    if (method === 'GET' && sub === 'timeline') return jsonResponse(buildVoucherTimeline(voucher))
    if (method === 'GET' && sub === 'notifications') {
      return jsonResponse(buildVoucherNotifications(voucher))
    }
    if (method === 'GET' && sub === 'validations') {
      return jsonResponse(buildVoucherValidations(voucher))
    }
    if (method === 'GET' && sub === 'tse') return jsonResponse(buildVoucherTseInfo(voucher))
    if (method === 'GET' && sub === 'pdf') {
      return blobResponse(
        createMockPdfBlob(`Voucher ${voucher.code ?? voucher.id}`, [
          voucher.beneficiary?.name ?? '',
          voucher.benefit?.name ?? '',
        ]),
        'application/pdf',
        `voucher-${voucher.code ?? voucher.id}.pdf`,
      )
    }
    if (method === 'POST' && sub === 'cancel') {
      const body = await parseJsonBody<{ reason?: string }>(init)
      voucher.status = 'CANCELLED'
      voucher.cancellation = {
        reason: 'ELO_CANCELLED',
        at: new Date().toISOString(),
        byUserId: currentUserId ?? 'usr-admin-01',
        replacedBy: null,
        justification: body.reason ?? 'Cancelado pelo operador (mock)',
      }
      return jsonResponse(voucher)
    }
    if (method === 'POST' && sub === 'send-email') {
      return jsonResponse({ notificationId: `ntf-mail-${++db.nextId}` })
    }
  }

  // Single voucher by id or code
  const voucherMatch = path.match(/^\/vouchers\/([^/]+)$/)
  if (method === 'GET' && voucherMatch) {
    const idOrCode = decodeURIComponent(voucherMatch[1]).toUpperCase()
    const voucher = db.vouchers.find(
      (v) => v.id.toUpperCase() === idOrCode || v.code?.toUpperCase() === idOrCode,
    )
    if (!voucher) return errorResponse(404, 'Voucher não encontrado', 'VOUCHER_NOT_FOUND')
    return jsonResponse(voucher)
  }

  // Validations (single or batch)
  if (method === 'POST' && path === '/validations') {
    const body = await parseJsonBody<
      | {
          method: 'QR' | 'CODE'
          code?: string
          qr_payload?: string
          idempotency_key: string
          action: 'READ' | 'CONSUME'
        }
      | Array<{
          method: 'QR' | 'CODE'
          code?: string
          qr_payload?: string
          idempotency_key: string
          action: 'READ' | 'CONSUME'
        }>
    >(init)

    const processOne = (item: {
      code?: string
      qr_payload?: string
      idempotency_key: string
      action: 'READ' | 'CONSUME'
    }): ReadVoucherResult => {
      const lookup = (item.code ?? item.qr_payload ?? '').trim().toUpperCase()
      const voucher = db.vouchers.find(
        (v) =>
          v.code?.toUpperCase() === lookup ||
          v.id.toUpperCase() === lookup ||
          (lookup.length > 0 && lookup.includes(v.code?.toUpperCase() ?? '___')),
      )
      if (!voucher) {
        return {
          idempotency_key: item.idempotency_key,
          validation_event_id: null,
          code: lookup,
          outcome: 'UNKNOWN_CODE',
          replayed: false,
          rejection_reason: 'Código não encontrado na base fictícia.',
        }
      }
      if (voucher.status === 'CONSUMED') {
        return {
          idempotency_key: item.idempotency_key,
          validation_event_id: `vevt-${++db.nextId}`,
          code: voucher.code,
          outcome: 'ALREADY_CONSUMED',
          replayed: false,
          rejection_reason: 'Voucher já foi consumido anteriormente.',
          voucher: {
            id: voucher.id,
            code: voucher.code,
            benefit_name: voucher.benefit?.name ?? 'Benefício',
            value_snapshot: voucher.valueSnapshotCents,
            quantitative_reference: voucher.quantitativeReference,
            status: voucher.status,
          },
          ...(item.action === 'READ' ? { voucher_details: voucher } : {}),
        }
      }
      if (voucher.status === 'EXPIRED') {
        return {
          idempotency_key: item.idempotency_key,
          validation_event_id: `vevt-${++db.nextId}`,
          code: voucher.code,
          outcome: 'EXPIRED',
          replayed: false,
          rejection_reason: 'Voucher vencido.',
          voucher: {
            id: voucher.id,
            code: voucher.code,
            benefit_name: voucher.benefit?.name ?? 'Benefício',
            value_snapshot: voucher.valueSnapshotCents,
            quantitative_reference: voucher.quantitativeReference,
            status: voucher.status,
          },
          ...(item.action === 'READ' ? { voucher_details: voucher } : {}),
        }
      }
      if (voucher.status === 'CANCELLED' || voucher.status === 'BLOCKED') {
        return {
          idempotency_key: item.idempotency_key,
          validation_event_id: `vevt-${++db.nextId}`,
          code: voucher.code,
          outcome: 'BLOCKED',
          replayed: false,
          rejection_reason: 'Voucher cancelado ou bloqueado.',
          voucher: {
            id: voucher.id,
            code: voucher.code,
            benefit_name: voucher.benefit?.name ?? 'Benefício',
            value_snapshot: voucher.valueSnapshotCents,
            quantitative_reference: voucher.quantitativeReference,
            status: voucher.status,
          },
          ...(item.action === 'READ' ? { voucher_details: voucher } : {}),
        }
      }

      if (item.action === 'CONSUME') {
        const now = new Date().toISOString()
        voucher.status = 'CONSUMED'
        voucher.validatedAt = voucher.validatedAt ?? now
        voucher.consumedAt = now
        voucher.consumedPeriod = CURRENT_PERIOD
      }

      return {
        idempotency_key: item.idempotency_key,
        validation_event_id: `vevt-${++db.nextId}`,
        code: voucher.code,
        outcome: 'SUCCESS',
        replayed: false,
        voucher: {
          id: voucher.id,
          code: voucher.code,
          benefit_name: voucher.benefit?.name ?? 'Benefício',
          value_snapshot: voucher.valueSnapshotCents,
          quantitative_reference: voucher.quantitativeReference,
          status: voucher.status,
        },
        ...(item.action === 'READ' ? { voucher_details: voucher } : {}),
      }
    }

    if (Array.isArray(body)) {
      return jsonResponse(body.map(processOne))
    }
    return jsonResponse(processOne(body))
  }

  return null
}
