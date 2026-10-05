import { describe, expect, it } from 'vitest'
import type { Membership, User } from '../types/auth.types'
import { describeScope } from './scope-summary'

const PAR = { id: 'c-par', name: 'PORTO ALTO RESORT' }

function user(overrides: Partial<User>): User {
  return {
    id: 'u1',
    tenant: 'gav',
    establishmentId: null,
    establishment: null,
    permissions: [],
    pagana: false,
    ...overrides,
  }
}

function membership(overrides: Partial<Membership>): Membership {
  return { company: PAR, allUnits: false, units: [], ...overrides }
}

describe('describeScope', () => {
  it('uma sala: "EMPRESA · SALA"', () => {
    const scope = describeScope(
      user({
        memberships: [membership({ units: [{ id: 'u-dia', name: 'GRAMADO - DIA' }] })],
      }),
    )

    expect(scope.kind).toBe('memberships')
    expect(scope.label).toBe('PORTO ALTO RESORT · GRAMADO - DIA')
    expect(scope.companies).toEqual([
      { name: 'PORTO ALTO RESORT', allUnits: false, units: ['GRAMADO - DIA'] },
    ])
  })

  it('várias salas de uma empresa: "EMPRESA · N salas"', () => {
    const units = ['DIA', 'NOITE', 'CASA LUGANO', 'HORTÊNSIAS', 'LUGUITO'].map((n) => ({
      id: n,
      name: `GRAMADO - ${n}`,
    }))
    const scope = describeScope(user({ memberships: [membership({ units })] }))

    expect(scope.label).toBe('PORTO ALTO RESORT · 5 salas')
    expect(scope.companies[0].units).toHaveLength(5)
  })

  it('uma empresa inteira: "EMPRESA · todas as salas"', () => {
    const scope = describeScope(user({ memberships: [membership({ allUnits: true })] }))

    expect(scope.label).toBe('PORTO ALTO RESORT · todas as salas')
  })

  it('várias empresas, todas inteiras: "N empresas · todas as salas"', () => {
    const memberships = Array.from({ length: 7 }, (_, i) =>
      membership({ company: { id: `c${i}`, name: `EMPRESA ${i}` }, allUnits: true }),
    )
    const scope = describeScope(user({ memberships }))

    expect(scope.label).toBe('7 empresas · todas as salas')
    expect(scope.companies).toHaveLength(7)
  })

  it('várias empresas com salas nomeadas: soma as salas', () => {
    const scope = describeScope(
      user({
        memberships: [
          membership({ units: [{ id: 'a', name: 'A' }] }),
          membership({
            company: { id: 'c2', name: 'OUTRA' },
            units: [
              { id: 'b', name: 'B' },
              { id: 'c', name: 'C' },
            ],
          }),
        ],
      }),
    )

    expect(scope.label).toBe('2 empresas · 3 salas')
  })

  it('várias empresas misturando inteira e restrita: só conta empresas', () => {
    const scope = describeScope(
      user({
        memberships: [
          membership({ allUnits: true }),
          membership({ company: { id: 'c2', name: 'OUTRA' }, units: [{ id: 'b', name: 'B' }] }),
        ],
      }),
    )

    expect(scope.label).toBe('2 empresas')
  })

  it('pagana sem vínculo: "Acesso irrestrito"', () => {
    const scope = describeScope(user({ pagana: true, memberships: [] }))

    expect(scope.kind).toBe('unrestricted')
    expect(scope.label).toBe('Acesso irrestrito')
  })

  it('pagana COM vínculo mostra o vínculo, não o irrestrito', () => {
    const scope = describeScope(
      user({ pagana: true, memberships: [membership({ allUnits: true })] }),
    )

    expect(scope.label).toBe('PORTO ALTO RESORT · todas as salas')
  })

  it('central sem vínculo: "Sem vínculo"', () => {
    expect(describeScope(user({ memberships: [] })).label).toBe('Sem vínculo')
    expect(describeScope(user({ memberships: [] })).kind).toBe('none')
  })

  it('sem o campo memberships (API antiga ou antes do /auth/me): desconhecido', () => {
    const scope = describeScope(user({}))

    expect(scope.kind).toBe('unknown')
    expect(scope.label).toBe('')
  })

  it('conta de parceiro: o nome do estabelecimento', () => {
    const scope = describeScope(
      user({
        establishmentId: 'e1',
        establishment: { id: 'e1', name: 'RESTAURANTE CALDINHO DO NENEM' },
        memberships: [],
      }),
    )

    expect(scope.kind).toBe('establishment')
    expect(scope.label).toBe('RESTAURANTE CALDINHO DO NENEM')
  })
})
