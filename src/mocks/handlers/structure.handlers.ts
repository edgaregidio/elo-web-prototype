import type { UpdateBeneficiaryInput } from '../../features/beneficiaries/types/beneficiary.types'
import {
  getMultiParam,
  matchesSearch,
  paginate,
  parseBooleanParam,
  sortItems,
} from '../utils/pagination'
import { errorResponse, jsonResponse, parseJsonBody } from '../utils/response'
import type { MockHandler } from './types'

export const structureHandlers: MockHandler = async ({
  method,
  path,
  searchParams,
  init,
  db,
}) => {
  // Companies & units
  if (method === 'GET' && path === '/companies') {
    const search = searchParams.get('search')
    const items = db.companies.filter((c) =>
      matchesSearch(search, [c.name, c.acronym, c.document]),
    )
    return jsonResponse(paginate(items, searchParams))
  }

  const companyUnitsMatch = path.match(/^\/companies\/([^/]+)\/units$/)
  if (method === 'GET' && companyUnitsMatch) {
    const companyId = decodeURIComponent(companyUnitsMatch[1])
    const active = parseBooleanParam(searchParams.get('active'))
    const items = db.units.filter((u) => {
      if (u.companyId !== companyId) return false
      if (active !== null && u.active !== active) return false
      return true
    })
    return jsonResponse(paginate(items, searchParams, 100))
  }

  if (method === 'GET' && path === '/structure/pending') {
    return jsonResponse(paginate(db.structurePending, searchParams))
  }

  // Establishments
  if (method === 'GET' && path === '/establishments/cities') {
    const search = searchParams.get('search')
    const cities = Array.from(new Set(db.establishments.map((e) => e.city)))
      .filter((c) => matchesSearch(search, [c]))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    return jsonResponse(paginate(cities, searchParams, 100))
  }

  if (method === 'GET' && path === '/establishments/segments') {
    const search = searchParams.get('search')
    const segments = Array.from(new Set(db.establishments.map((e) => e.segment)))
      .filter((s) => matchesSearch(search, [s]))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    return jsonResponse(paginate(segments, searchParams, 100))
  }

  if (method === 'GET' && path === '/establishments') {
    const search = searchParams.get('search')
    const city = searchParams.get('city')
    const segment = searchParams.get('segment')
    const active = parseBooleanParam(searchParams.get('active'))

    let items = db.establishments.filter((e) => {
      if (!matchesSearch(search, [e.name, e.document, e.city, e.segment])) return false
      if (city && e.city !== city) return false
      if (segment && e.segment !== segment) return false
      if (active !== null && e.active !== active) return false
      return true
    })
    items = sortItems(items, searchParams.get('sort'), {
      name: (e) => e.name,
      city: (e) => e.city,
      segment: (e) => e.segment,
      active: (e) => e.active,
      createdAt: (e) => e.createdAt,
    })
    return jsonResponse(paginate(items, searchParams))
  }

  const estCompaniesMatch = path.match(/^\/establishments\/([^/]+)\/companies$/)
  if (method === 'PUT' && estCompaniesMatch) {
    const id = decodeURIComponent(estCompaniesMatch[1])
    const est = db.establishments.find((e) => e.id === id)
    if (!est) return errorResponse(404, 'Parceiro não encontrado')
    const body = await parseJsonBody<{ companyIds?: string[] }>(init)
    const ids = body.companyIds ?? []
    est.companies = db.companies
      .filter((c) => ids.includes(c.id))
      .map((c) => ({ id: c.id, name: c.name, acronym: c.acronym }))
    est.updatedAt = new Date().toISOString()
    return jsonResponse(est)
  }

  const estMatch = path.match(/^\/establishments\/([^/]+)$/)
  if (estMatch) {
    const id = decodeURIComponent(estMatch[1])
    const est = db.establishments.find((e) => e.id === id)
    if (!est) return errorResponse(404, 'Parceiro não encontrado')
    if (method === 'GET') return jsonResponse(est)
    if (method === 'PATCH') {
      const body = await parseJsonBody<{
        invoicePaymentTermDays?: number | null
        billingCompanyId?: string | null
      }>(init)
      if ('invoicePaymentTermDays' in body) {
        est.invoicePaymentTermDays = body.invoicePaymentTermDays ?? null
      }
      if ('billingCompanyId' in body) {
        const comp = body.billingCompanyId
          ? db.companies.find((c) => c.id === body.billingCompanyId)
          : null
        est.billingCompany = comp
          ? { id: comp.id, name: comp.name, document: comp.document ?? '' }
          : null
      }
      est.updatedAt = new Date().toISOString()
      return jsonResponse(est)
    }
  }

  // Benefits
  if (method === 'GET' && path === '/benefits') {
    const search = searchParams.get('search')
    const establishment = searchParams.get('establishment')
    let items = db.benefits.filter((b) => {
      if (!matchesSearch(search, [b.name, b.establishment?.name, b.displayLabel])) return false
      if (establishment && b.establishment?.id !== establishment && b.establishmentId !== establishment) {
        return false
      }
      return true
    })
    items = sortItems(items, searchParams.get('sort'), {
      name: (b) => b.name,
      createdAt: (b) => b.createdAt,
    })
    return jsonResponse(paginate(items, searchParams))
  }

  const benefitMatch = path.match(/^\/benefits\/([^/]+)$/)
  if (benefitMatch) {
    const id = decodeURIComponent(benefitMatch[1])
    const benefit = db.benefits.find((b) => b.id === id)
    if (!benefit) return errorResponse(404, 'Benefício não encontrado')
    if (method === 'GET') return jsonResponse(benefit)
    if (method === 'PATCH') {
      const body = await parseJsonBody<{ eligibleKinds?: ('COUPLE' | 'COMPANY')[] }>(init)
      if (body.eligibleKinds) benefit.eligibleKinds = body.eligibleKinds
      benefit.updatedAt = new Date().toISOString()
      return jsonResponse(benefit)
    }
  }

  // Beneficiaries
  if (method === 'GET' && path === '/beneficiaries') {
    const search = searchParams.get('search')
    const kind = searchParams.get('kind')
    const classifications = getMultiParam(searchParams, 'classification')

    let items = db.beneficiaries.filter((b) => {
      if (!matchesSearch(search, [b.name, b.email, b.phone])) return false
      if (kind && b.kind !== kind) return false
      if (classifications.length > 0) {
        const cls =
          b.profile && 'classification' in b.profile ? b.profile.classification : undefined
        if (!cls || !classifications.includes(cls)) return false
      }
      return true
    })
    items = sortItems(items, searchParams.get('sort'), {
      name: (b) => b.name,
      createdAt: (b) => b.createdAt,
    })
    return jsonResponse(paginate(items, searchParams))
  }

  const beneficiaryMatch = path.match(/^\/beneficiaries\/([^/]+)$/)
  if (beneficiaryMatch) {
    const id = decodeURIComponent(beneficiaryMatch[1])
    const ben = db.beneficiaries.find((b) => b.id === id)
    if (!ben) return errorResponse(404, 'Beneficiário não encontrado')
    if (method === 'GET') return jsonResponse(ben)
    if (method === 'PATCH') {
      const body = await parseJsonBody<UpdateBeneficiaryInput>(init)
      if (body.name !== undefined) ben.name = body.name
      if (body.phone !== undefined) ben.phone = body.phone
      if (body.email !== undefined) ben.email = body.email
      if (body.coupleProfile) {
        ben.profile = { ...(ben.profile ?? {}), ...body.coupleProfile }
      }
      if (body.companyProfile) {
        ben.profile = {
          classification: 'PARTNER',
          ...(ben.profile ?? {}),
          ...body.companyProfile,
        }
      }
      ben.updatedAt = new Date().toISOString()
      return jsonResponse(ben)
    }
  }

  return null
}
