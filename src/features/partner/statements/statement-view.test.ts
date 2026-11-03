import { describe, expect, it } from 'vitest'
import { STATEMENT_STATUSES, STATEMENT_STATUS_LABELS } from '../../statements/types/statement.types'
import { monthLabel, statementTone } from './statement-view'

describe('statement-view', () => {
  it('mês por extenso', () => {
    expect(monthLabel('2026-10')).toBe('outubro de 2026')
    expect(monthLabel('2026-01')).toBe('janeiro de 2026')
    expect(monthLabel('lixo')).toBe('lixo')
  })

  it('os 8 estados têm rótulos distintos e todos têm cor', () => {
    expect(STATEMENT_STATUSES).toHaveLength(8)
    const labels = STATEMENT_STATUSES.map((s) => STATEMENT_STATUS_LABELS[s])
    expect(new Set(labels).size).toBe(8)
    for (const s of STATEMENT_STATUSES) expect(statementTone(s)).toBeTruthy()
  })

  it('só REJECTED é vermelho; OPEN e CLOSED são neutros', () => {
    expect(statementTone('REJECTED')).toBe('red')
    expect(statementTone('OPEN')).toBe('slate')
    expect(statementTone('CLOSED')).toBe('slate')
    expect(statementTone('PAID')).toBe('green')
  })
})
