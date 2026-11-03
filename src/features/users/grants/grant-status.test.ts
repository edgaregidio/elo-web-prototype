import { describe, expect, it } from 'vitest'
import { getGrantStatus } from './grant-status'

describe('getGrantStatus', () => {
  it('sem expiresAt e effective !== false: ativa, sem prazo', () => {
    expect(
      getGrantStatus({
        permission: 'canIssueVouchers',
        expiresAt: null,
        grantedVia: null,
        grantedBy: null,
      }),
    ).toEqual({
      status: 'active',
      label: 'Ativa',
      dateText: 'Sem prazo de expiração',
    })
  })

  it('expiresAt no futuro: ativa, com a data', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    const result = getGrantStatus({
      permission: 'canIssueVouchers',
      expiresAt: future,
      grantedVia: null,
      grantedBy: null,
    })
    expect(result.status).toBe('active')
    expect(result.dateText).toMatch(/^Válida até /)
  })

  it('expiresAt no passado: expirada, com a data', () => {
    const past = new Date(Date.now() - 86_400_000).toISOString()
    const result = getGrantStatus({
      permission: 'canIssueVouchers',
      expiresAt: past,
      grantedVia: null,
      grantedBy: null,
    })
    expect(result.status).toBe('expired')
    expect(result.dateText).toMatch(/^Expirou em /)
  })

  it('effective: false (fora do escopo do canal): inativa, mesmo sem expiresAt', () => {
    expect(
      getGrantStatus({
        permission: 'canIssueVouchers',
        expiresAt: null,
        grantedVia: null,
        grantedBy: null,
        effective: false,
      }),
    ).toEqual({
      status: 'inactive',
      label: 'Inativa',
      dateText: 'Fora do escopo do canal',
    })
  })

  it('expiresAt inválido (data que não parseia): tratado como sem expiração', () => {
    const result = getGrantStatus({
      permission: 'canIssueVouchers',
      expiresAt: 'not-a-date',
      grantedVia: null,
      grantedBy: null,
    })
    expect(result.status).toBe('active')
    expect(result.dateText).toBe('Sem prazo de expiração')
  })

  it('revogada (revokedAt ou status REVOKED): "Revogada", nunca ativa, mesmo sem prazo', () => {
    const result = getGrantStatus({
      permission: 'canIssueVouchers',
      expiresAt: null,
      grantedVia: null,
      grantedBy: null,
      revokedAt: '2026-10-20T15:00:00.000Z',
      status: 'REVOKED',
    })
    expect(result.status).toBe('revoked')
    expect(result.label).toBe('Revogada')
    expect(result.dateText).toMatch(/^Revogada em /)
  })

  it('status do servidor vence o relógio do navegador (EXPIRED com expiresAt "no futuro")', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    expect(
      getGrantStatus({
        permission: 'canIssueVouchers',
        expiresAt: future,
        grantedVia: null,
        grantedBy: null,
        status: 'EXPIRED',
      }).status,
    ).toBe('expired')
  })

  it('o relógio só endurece: cache dizendo ACTIVE com expiresAt já passado vira "Expirada"', () => {
    const past = new Date(Date.now() - 60_000).toISOString()
    expect(
      getGrantStatus({
        permission: 'canIssueVouchers',
        expiresAt: past,
        grantedVia: null,
        grantedBy: null,
        status: 'ACTIVE',
      }).status,
    ).toBe('expired')
  })
})
