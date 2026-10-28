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
