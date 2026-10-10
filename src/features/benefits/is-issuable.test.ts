import { describe, expect, it } from 'vitest'
import { isIssuable } from './is-issuable'

const establishment = { id: 'est-1', name: 'Churrascaria' }

describe('isIssuable', () => {
  it('aceita um benefício com estabelecimento e valor próprio', () => {
    expect(isIssuable({ valueOptionsCents: [5000], establishment, establishmentId: null })).toBe(
      true,
    )
  })

  it('recusa um benefício de segmento — a API responde SEGMENT_NOT_ISSUABLE', () => {
    expect(
      isIssuable({ valueOptionsCents: [5000], establishment: null, establishmentId: null }),
    ).toBe(false)
  })

  it('aceita lista não vazia; recusa vazia (dado legado)', () => {
    expect(
      isIssuable({ valueOptionsCents: [5000, 10000], establishment, establishmentId: null }),
    ).toBe(true)
    expect(isIssuable({ valueOptionsCents: [], establishment, establishmentId: null })).toBe(false)
  })

  it('resposta antiga só com valueTierCents continua emissível', () => {
    expect(isIssuable({ valueTierCents: 5000, establishment, establishmentId: null })).toBe(true)
    expect(isIssuable({ valueTierCents: null, establishment, establishmentId: null })).toBe(false)
  })

  it('aceita quando só o establishmentId veio, sem o objeto', () => {
    // A listagem devolve `establishment`; alguns formulários carregam só o id.
    expect(
      isIssuable({ valueOptionsCents: [5000], establishment: null, establishmentId: 'est-1' }),
    ).toBe(true)
  })
})
