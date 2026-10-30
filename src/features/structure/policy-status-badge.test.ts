import { describe, expect, it, vi } from 'vitest'
import { policyStatusBadge } from './policy-status-badge'
import * as syncFrom from '../sync-policy/sync-from'

// O `syncFrom` é meia-noite de São Paulo. Os testes rodam com
// TZ=America/Sao_Paulo, então comparar a data não distingue um formatador do
// fuso do navegador; o espião prova que o chip delega ao `formatSyncFrom`,
// fixo em São Paulo (testado em sync-from.test.ts).
vi.mock('../sync-policy/sync-from', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../sync-policy/sync-from')>()
  return { ...actual, formatSyncFrom: vi.fn(actual.formatSyncFrom) }
})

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

  it('ACTIVE com syncFrom: data no fuso de São Paulo (formatSyncFrom), nunca o do navegador', () => {
    const iso = '2026-10-01T03:00:00.000Z'
    expect(policyStatusBadge(policy({ syncFrom: iso })).label).toBe('Ativa desde 01/10/2026')
    expect(syncFrom.formatSyncFrom).toHaveBeenCalledWith(iso)
  })

  it('ACTIVE com syncFrom inválido: "Ativa", sem quebrar a árvore (Intl lança RangeError)', () => {
    expect(policyStatusBadge(policy({ syncFrom: 'não-é-data' })).label).toBe('Ativa')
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
