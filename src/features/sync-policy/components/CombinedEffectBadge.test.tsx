import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CombinedEffectBadge } from './CombinedEffectBadge'

describe('CombinedEffectBadge (PP-345)', () => {
  it.each([
    [
      { kind: 'blocked', by: 'policy-missing', policy: 'missing', global: 'in' },
      'Não sincroniza: falta política',
    ],
    [
      { kind: 'blocked', by: 'global-filter', policy: 'in', global: 'out' },
      'Não sincroniza: fora do filtro global',
    ],
    [
      { kind: 'blocked', by: 'policy-not-listed', policy: 'notListed', global: 'in' },
      'Não sincroniza: a empresa lista unidades e esta não tem política própria',
    ],
    [
      { kind: 'syncs', since: '2026-05-29T03:00:00.000Z', partial: false },
      'Sincroniza desde 29/05/2026',
    ],
    [
      { kind: 'unknown', since: '2026-05-29T03:00:00.000Z' },
      'Política ativa desde 29/05/2026; o filtro global não pôde ser conferido',
    ],
  ] as const)('%o', (effect, text) => {
    render(<CombinedEffectBadge effect={effect} />)
    expect(screen.getByText(text)).toBeInTheDocument()
  })
})
