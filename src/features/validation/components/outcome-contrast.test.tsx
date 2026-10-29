import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { OUTCOME_COPY } from '../outcomes'
import type { ValidationOutcome } from '../types/validation.types'
import { ValidationResult } from './ValidationResult'

/**
 * PP-557: contraste >= 4.5:1 do ícone/tom dos seis desfechos sobre o tom de 10%
 * em cima do card. Claro: 800 (5,8 a 6,7); escuro: 400 (5,5 a 8,5). Os tokens
 * 600/500 antigos davam 2,75 a 3,17 no claro.
 */
describe('tons dos desfechos', () => {
  it.each(Object.keys(OUTCOME_COPY) as ValidationOutcome[])(
    '%s usa tom 800 no claro e 400 no escuro',
    (outcome) => {
      const { container } = render(
        <ValidationResult
          result={{ idempotency_key: 'k', validation_event_id: 'e', outcome, replayed: false }}
          onRetry={() => {}}
        />,
      )
      const badge = container.querySelector('section > div > div')!
      expect(badge.className).toMatch(/text-(green|amber|red)-800 dark:text-(green|amber|red)-400/)
      expect(container.querySelector('section')).toHaveAttribute('role', 'status')
    },
  )
})

/**
 * A mesma garantia em números: razão de contraste WCAG do texto do tom (800 no
 * claro, 400 no escuro) sobre o tom de 10% em cima do card. Cores do palette do
 * Tailwind; card = `--color-card` de `index.css` (#f9fafb claro, #1a1a1a escuro).
 */
function channel(v: number) {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
function luminance([r, g, b]: number[]) {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}
function over(fg: number[], bg: number[], alpha: number) {
  return fg.map((v, i) => Math.round(v * alpha + bg[i] * (1 - alpha)))
}
function ratio(a: number[], b: number[]) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('razão de contraste dos tons (WCAG AA, 4.5:1)', () => {
  const CARD_LIGHT = [249, 250, 251]
  const CARD_DARK = [26, 26, 26]
  const TONES = {
    success: { c500: [34, 197, 94], c800: [22, 101, 52], c400: [74, 222, 128] },
    warning: { c500: [245, 158, 11], c800: [146, 64, 14], c400: [251, 191, 36] },
    danger: { c500: [239, 68, 68], c800: [153, 27, 27], c400: [248, 113, 113] },
  }

  it.each(Object.entries(TONES))('%s: texto 800 no claro e 400 no escuro passam de 4.5', (_, t) => {
    expect(ratio(t.c800, over(t.c500, CARD_LIGHT, 0.1))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(t.c400, over(t.c500, CARD_DARK, 0.1))).toBeGreaterThanOrEqual(4.5)
  })
})
