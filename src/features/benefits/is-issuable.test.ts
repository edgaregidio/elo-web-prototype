import { describe, expect, it } from 'vitest'
import { isIssuable } from './is-issuable'

const establishment = { id: 'est-1', name: 'Churrascaria' }

describe('isIssuable', () => {
  it('aceita um benefício com estabelecimento e valor próprio', () => {
    expect(isIssuable({ valueTierCents: 5000, establishment, establishmentId: null })).toBe(
      true,
    )
  })

  it('recusa um benefício de segmento — a API responde SEGMENT_NOT_ISSUABLE', () => {
    expect(
      isIssuable({ valueTierCents: 5000, establishment: null, establishmentId: null }),
    ).toBe(false)
  })

  it('recusa um benefício sem valor próprio — a API responde BENEFIT_NOT_PRICED', () => {
    expect(isIssuable({ valueTierCents: null, establishment, establishmentId: null })).toBe(
      false,
    )
  })

  it('não confunde valor ausente com valor zero', () => {
    // `null / 100` é `0` em JavaScript, então uma checagem por veracidade
    // trataria os dois igual. Zero nem existe no backend — o CHECK
    // `value_tier_cents > 0` o recusa —, mas a checagem tem de dizer o que
    // quer dizer, e não depender de um invariante do outro lado da rede.
    expect(isIssuable({ valueTierCents: 0, establishment, establishmentId: null })).toBe(
      true,
    )
  })

  it('aceita quando só o establishmentId veio, sem o objeto', () => {
    // A listagem devolve `establishment`; alguns formulários carregam só o id.
    expect(
      isIssuable({ valueTierCents: 5000, establishment: null, establishmentId: 'est-1' }),
    ).toBe(true)
  })
})
