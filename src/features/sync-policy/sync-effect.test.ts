import { describe, expect, it } from 'vitest'
import type { BusinessUnit, Company } from '../companies/types/company.types'
import type { SyncFilterDocument } from '../sync-config/types/sync-config.types'
import {
  combinedEffect,
  companyEffect,
  globalGateForCompany,
  globalGateForUnit,
  unitEffect,
} from './sync-effect'

const filter = (partial: Partial<SyncFilterDocument> = {}): SyncFilterDocument => ({
  tenants: [],
  units: [],
  partners: [],
  giftTypes: {},
  ...partial,
})

type CompanyLike = Pick<Company, 'tseId' | 'policyRow' | 'scopeEntry'>
type UnitLike = Pick<BusinessUnit, 'tseId' | 'policyRow' | 'scopeEntry'>

const ROW = {
  status: 'ACTIVE',
  syncVouchers: true,
  sendIssuedEmail: false,
  syncFrom: '2026-05-29T03:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
}

const activeCompany = (over: Partial<CompanyLike> = {}): CompanyLike => ({
  tseId: '7',
  policyRow: ROW,
  scopeEntry: { included: true, wholeCompany: true, syncFrom: ROW.syncFrom },
  ...over,
})

const unit = (over: Partial<UnitLike> = {}): UnitLike => ({
  tseId: '152',
  policyRow: null,
  scopeEntry: { included: true, syncFrom: ROW.syncFrom, syncFromInherited: true },
  ...over,
})

describe('globalGate (PP-345, D7)', () => {
  it('lista vazia = sem estreitamento', () => {
    expect(globalGateForCompany({ tseId: '7' }, filter())).toBe('in')
    expect(globalGateForUnit({ tseId: '152' }, { tseId: '7' }, filter())).toBe('in')
  })

  it('tenants sem a empresa → fora', () => {
    expect(globalGateForCompany({ tseId: '7' }, filter({ tenants: ['9'] }))).toBe('out')
    expect(globalGateForUnit({ tseId: '152' }, { tseId: '7' }, filter({ tenants: ['9'] }))).toBe(
      'out',
    )
  })

  it('units preenchido: empresa parcial; unidade fora da lista fica fora', () => {
    const f = filter({ tenants: ['7'], units: ['152'] })
    expect(globalGateForCompany({ tseId: '7' }, f)).toBe('partial')
    expect(globalGateForUnit({ tseId: '152' }, { tseId: '7' }, f)).toBe('in')
    expect(globalGateForUnit({ tseId: '153' }, { tseId: '7' }, f)).toBe('out')
  })

  it('sem filtro ou sem id do TSE → desconhecido, nunca "dentro"', () => {
    expect(globalGateForCompany({ tseId: '7' }, null)).toBe('unknown')
    expect(globalGateForCompany({ tseId: null }, filter({ tenants: ['7'] }))).toBe('unknown')
    expect(globalGateForUnit({ tseId: null }, { tseId: '7' }, filter({ units: ['1'] }))).toBe(
      'unknown',
    )
  })
})

describe('efeito combinado', () => {
  it('os dois abertos: sincroniza desde o syncFrom do documento', () => {
    expect(companyEffect(activeCompany(), filter())).toEqual({
      kind: 'syncs',
      since: ROW.syncFrom,
      partial: false,
    })
  })

  it('portão "falta política": empresa no recorte sem linha', () => {
    const company = activeCompany({
      policyRow: null,
      scopeEntry: { included: false, wholeCompany: false, syncFrom: null },
    })
    expect(companyEffect(company, filter({ tenants: ['7'] }))).toMatchObject({
      kind: 'blocked',
      by: 'policy-missing',
    })
  })

  it('portão "fora do filtro global": empresa ACTIVE com tseId fora de tenants', () => {
    expect(companyEffect(activeCompany(), filter({ tenants: ['9'] }))).toMatchObject({
      kind: 'blocked',
      by: 'global-filter',
    })
  })

  it('os dois fechados → both', () => {
    const company = activeCompany({
      policyRow: { ...ROW, status: 'PAUSED' },
      scopeEntry: { included: false, wholeCompany: false, syncFrom: null },
    })
    expect(companyEffect(company, filter({ tenants: ['9'] }))).toMatchObject({
      kind: 'blocked',
      by: 'both',
      policy: 'off',
    })
  })

  it('irmã sem linha numa empresa que lista unidades → policy-not-listed', () => {
    const company = activeCompany({
      scopeEntry: { included: true, wholeCompany: false, syncFrom: ROW.syncFrom },
    })
    const sibling = unit({
      scopeEntry: { included: false, syncFrom: null, syncFromInherited: false },
    })
    expect(unitEffect(sibling, company, filter())).toMatchObject({
      kind: 'blocked',
      by: 'policy-not-listed',
    })
  })

  it('unidade cuja empresa não tem política herda o motivo da empresa', () => {
    const company = activeCompany({
      policyRow: null,
      scopeEntry: { included: false, wholeCompany: false, syncFrom: null },
    })
    const u = unit({ scopeEntry: { included: false, syncFrom: null, syncFromInherited: false } })
    expect(unitEffect(u, company, filter())).toMatchObject({ by: 'policy-missing' })
  })

  it('política ok e filtro desconhecido → unknown com a data', () => {
    expect(companyEffect(activeCompany(), null)).toEqual({ kind: 'unknown', since: ROW.syncFrom })
  })

  it('parcial: empresa com units no filtro', () => {
    expect(combinedEffect('in', 'partial', 'x')).toEqual({
      kind: 'syncs',
      since: 'x',
      partial: true,
    })
  })
})
