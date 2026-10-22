import { describe, expect, it } from 'vitest'
import { policyStatusBadge } from './policy-status-badge'

function policy(overrides: Partial<Parameters<typeof policyStatusBadge>[0]> = {}) {
  return {
    status: 'ACTIVE',
    syncVouchers: true,
    sendIssuedEmail: true,
    syncFrom: null,
    ...overrides,
  }
}

describe('policyStatusBadge', () => {
  it('ACTIVE com syncFrom: "Ativa desde DD/MM/AAAA", tom verde', () => {
    expect(policyStatusBadge(policy({ syncFrom: '2026-09-01T12:00:00.000Z' }))).toEqual({
      tone: 'green',
      label: 'Ativa desde 01/09/2026',
    })
  })

  it('ACTIVE sem syncFrom: "Ativa", tom verde', () => {
    expect(policyStatusBadge(policy({ syncFrom: null }))).toEqual({
      tone: 'green',
      label: 'Ativa',
    })
  })

  it('PAUSED: "Pausada", tom âmbar', () => {
    expect(policyStatusBadge(policy({ status: 'PAUSED' }))).toEqual({
      tone: 'amber',
      label: 'Pausada',
    })
  })

  it('INACTIVE: "Inativa", tom slate', () => {
    expect(policyStatusBadge(policy({ status: 'INACTIVE' }))).toEqual({
      tone: 'slate',
      label: 'Inativa',
    })
  })

  it('status desconhecido: mostra o valor cru, não inventa rótulo', () => {
    expect(policyStatusBadge(policy({ status: 'SOMETHING_NEW' }))).toEqual({
      tone: 'slate',
      label: 'SOMETHING_NEW',
    })
  })
})
