import { describe, expect, it } from 'vitest'
import { Home, Store } from 'lucide-react'
import { mostSpecificActiveTo } from './nav-active'
import type { NavEntry } from './nav-items'

// Today's real NAV_ITEMS has no two leaves in a prefix relationship (that
// scenario disappeared with the "Benefícios" leaf, PP-101), so the "longest
// match wins" branch has no live fixture through SidebarLeft any more. A
// synthetic fixture exercises it directly instead of leaving it uncovered.
const FIXTURE: readonly NavEntry[] = [
  { kind: 'leaf', label: 'Início', to: '/', icon: Home },
  {
    kind: 'group',
    label: 'Parceiros',
    icon: Store,
    children: [
      { kind: 'leaf', label: 'Parceiros', to: '/parceiros', icon: Store },
      { kind: 'leaf', label: 'Benefícios', to: '/parceiros/beneficios', icon: Store },
    ],
  },
]

describe('mostSpecificActiveTo (PP-101 review)', () => {
  it('entre dois prefixos que casam, o `to` mais longo vence', () => {
    expect(mostSpecificActiveTo(FIXTURE, '/parceiros/beneficios')).toBe('/parceiros/beneficios')
  })

  it('só o prefixo curto casa: ele vence', () => {
    expect(mostSpecificActiveTo(FIXTURE, '/parceiros/abc')).toBe('/parceiros')
  })

  it('nenhum prefixo casa: undefined', () => {
    expect(mostSpecificActiveTo(FIXTURE, '/relatorios')).toBeUndefined()
  })

  it('"/" só casa com "/" (end: true evita falso-positivo em toda rota)', () => {
    expect(mostSpecificActiveTo(FIXTURE, '/parceiros')).toBe('/parceiros')
    expect(mostSpecificActiveTo([FIXTURE[0]], '/parceiros')).toBeUndefined()
  })
})
