import { describe, expect, it } from 'vitest'
import {
  batchSummary,
  billingLabel,
  companyOptions,
  salesUnitLabel,
  salesUnitOptions,
  sortBySalesUnit,
} from './sales-unit'
import type { StatementListItem } from './types/statement.types'

const GAV = { id: 'co-1', name: 'GAV SPE Gramado', acronym: 'GAV', document: '11222333000181' }
const OUTRA = { id: 'co-2', name: 'Outra SPE', acronym: null, document: null }

function st(over: Partial<StatementListItem>): StatementListItem {
  return {
    id: 's',
    period: '2026-09',
    status: 'PENDING_ATTACHMENT',
    consumedCount: 0,
    exceptionsApprovedCount: 0,
    totalDueCents: 0,
    statusChangedAt: '2026-10-01T00:00:00.000Z',
    ...over,
  }
}

describe('salesUnitLabel', () => {
  it('nome da sala, ou "Sem sala"', () => {
    expect(salesUnitLabel({ salesUnit: { id: 'u', name: 'GRAMADO - DIA' } })).toBe('GRAMADO - DIA')
    expect(salesUnitLabel({ salesUnit: null })).toBe('Sem sala')
  })
})

describe('billingLabel', () => {
  it('billedTo manda, com a sigla da empresa quando é a mesma', () => {
    expect(
      billingLabel({
        company: GAV,
        billedTo: { companyId: 'co-1', name: 'GAV SPE Gramado', cnpj: '11222333000181' },
      }),
    ).toBe('GAV · CNPJ 11.222.333/0001-81')
  })

  it('billedTo congelado de OUTRA empresa: o nome dela, nunca a sigla da de hoje', () => {
    expect(
      billingLabel({
        company: GAV,
        billedTo: { companyId: 'co-9', name: 'Antiga SPE', cnpj: '99888777000166' },
      }),
    ).toBe('Antiga SPE · CNPJ 99.888.777/0001-66')
  })

  it('sem billedTo, a empresa de hoje — e "sem CNPJ" quando ela não tem', () => {
    expect(billingLabel({ company: GAV, billedTo: null })).toBe('GAV · CNPJ 11.222.333/0001-81')
    expect(billingLabel({ company: OUTRA, billedTo: null })).toBe('Outra SPE · sem CNPJ')
  })

  it('API anterior ao PP-197 (sem nenhum dos dois): null', () => {
    expect(billingLabel({})).toBeNull()
  })
})

describe('sortBySalesUnit', () => {
  it('pela sala, o extrato sem sala por último', () => {
    const items = [
      st({ id: 'sem', salesUnit: null }),
      st({ id: 'noite', salesUnit: { id: 'n', name: 'GRAMADO - NOITE' } }),
      st({ id: 'canela', salesUnit: { id: 'c', name: 'CANELA' } }),
    ]
    expect(sortBySalesUnit(items).map((i) => i.id)).toEqual(['canela', 'noite', 'sem'])
  })
})

describe('batchSummary', () => {
  it('conta extratos, parceiros e salas', () => {
    expect(
      batchSummary([
        { establishmentId: 'p1', salesUnitId: 'a' },
        { establishmentId: 'p1', salesUnitId: 'b' },
        { establishmentId: 'p2', salesUnitId: 'a' },
      ]),
    ).toBe('3 extratos · 2 parceiros · 2 salas')
  })

  it('singular, e o extrato sem sala à parte', () => {
    expect(batchSummary([{ establishmentId: 'p1', salesUnitId: null }])).toBe(
      '1 extrato · 1 parceiro · 0 salas · 1 sem sala',
    )
  })

  it('a sala desconhecida (undefined) não é "sem sala" — sem nenhuma conhecida, nem fala de salas', () => {
    expect(batchSummary([{ establishmentId: 'p1' }])).toBe('1 extrato · 1 parceiro')
    expect(
      batchSummary([
        { establishmentId: 'p1', salesUnitId: 'a' },
        { establishmentId: 'p1', salesUnitId: undefined },
      ]),
    ).toBe('2 extratos · 1 parceiro · 1 sala')
  })
})

describe('opções dos filtros', () => {
  const items = [
    st({ id: '1', company: GAV, salesUnit: { id: 'dia', name: 'GRAMADO - DIA' } }),
    st({ id: '2', company: GAV, salesUnit: { id: 'dia', name: 'GRAMADO - DIA' } }),
    st({ id: '3', company: OUTRA, salesUnit: { id: 'canela', name: 'CANELA' } }),
    st({ id: '4', company: GAV, salesUnit: null }),
  ]

  it('empresas sem repetição, com o CNPJ formatado como dica', () => {
    expect(companyOptions(items)).toEqual([
      { value: 'co-1', label: 'GAV — GAV SPE Gramado', hint: '11.222.333/0001-81' },
      { value: 'co-2', label: 'Outra SPE', hint: 'sem CNPJ' },
    ])
  })

  it('salas sem repetição, só as da empresa escolhida', () => {
    expect(salesUnitOptions(items, null).map((o) => o.label)).toEqual(['CANELA', 'GRAMADO - DIA'])
    expect(salesUnitOptions(items, 'co-1').map((o) => o.label)).toEqual(['GRAMADO - DIA'])
  })
})
