import { describe, expect, it, vi } from 'vitest'
import { policyStatusBadge } from './policy-status-badge'
import { formatSyncFrom } from '../sync-policy/sync-from'
import * as format from '../../lib/format'

// O formatador genérico usa o fuso do navegador; o `syncFrom` é meia-noite de
// São Paulo. Os testes rodam com TZ=America/Sao_Paulo, então o espião é o que
// prova que o chip NÃO depende do fuso de quem abre a tela.
vi.mock('../../lib/format', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/format')>()
  return { ...actual, formatDate: vi.fn(actual.formatDate) }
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
    const syncFrom = '2026-10-01T03:00:00.000Z'
    expect(policyStatusBadge(policy({ syncFrom })).label).toBe(
      `Ativa desde ${formatSyncFrom(syncFrom)}`,
    )
    expect(format.formatDate).not.toHaveBeenCalled()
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
