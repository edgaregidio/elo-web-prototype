import { describe, expect, it } from 'vitest'
import { planHome } from './home-plan'

describe('planHome (T16.1e: blocos somados, sem repetir indicador)', () => {
  it('cada widget aparece uma vez, no primeiro bloco que o tem e pode mostrá-lo', () => {
    const plan = planHome([
      {
        id: 'admin',
        widgets: [
          { id: 'issued', allowed: true },
          { id: 'payoutMonth', allowed: true },
          { id: 'latestVouchers', allowed: false },
        ],
      },
      {
        id: 'finance',
        widgets: [
          { id: 'payoutMonth', allowed: true },
          { id: 'aging', allowed: true },
        ],
      },
      {
        id: 'operations',
        widgets: [
          { id: 'issued', allowed: true },
          { id: 'latestVouchers', allowed: true },
        ],
      },
    ])
    expect(plan).toEqual({
      admin: ['issued', 'payoutMonth'],
      finance: ['aging'],
      // Sem permissão no Administrativo, a lista cai para o Operacional.
      operations: ['latestVouchers'],
    })
  })
})
