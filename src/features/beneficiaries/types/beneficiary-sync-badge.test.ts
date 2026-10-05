import { describe, expect, it } from 'vitest'
import type { Beneficiary } from './beneficiary.types'
import { hasPendingSync, syncBadgeOf } from './beneficiary-sync-badge'

// Beneficiário-base só para preencher os campos que `syncBadgeOf` ignora —
// a função olha exclusivamente para `sync`, então o resto é ruído fixo.
function beneficiaryWithSync(sync: Beneficiary['sync']): Beneficiary {
  return {
    id: 'ben-1',
    kind: 'COUPLE',
    name: 'Maria e João',
    phone: null,
    email: null,
    source: 'TSE',
    sync,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

describe('syncBadgeOf', () => {
  it('PENDING vira selo âmbar de "Sincronizando com o TSE"', () => {
    const b = beneficiaryWithSync({
      status: 'PENDING',
      requestedAt: '2026-01-01T00:00:00.000Z',
      error: null,
    })
    expect(syncBadgeOf(b)).toEqual({ tone: 'amber', label: 'Sincronizando com o TSE' })
  })

  it('CONFLICT com mensagem de erro vira selo vermelho com a mensagem', () => {
    const b = beneficiaryWithSync({
      status: 'CONFLICT',
      requestedAt: '2026-01-01T00:00:00.000Z',
      error: 'COUPLE_PHONE_NOT_BRAZILIAN',
    })
    expect(syncBadgeOf(b)).toEqual({ tone: 'red', label: 'Falhou: COUPLE_PHONE_NOT_BRAZILIAN' })
  })

  it('CONFLICT sem mensagem degrada para "Falhou", nunca "Falhou: null"', () => {
    const b = beneficiaryWithSync({ status: 'CONFLICT', requestedAt: null, error: null })
    expect(syncBadgeOf(b)).toEqual({ tone: 'red', label: 'Falhou' })
  })

  it('CONFLICT com mensagem em branco também degrada para "Falhou"', () => {
    const b = beneficiaryWithSync({ status: 'CONFLICT', requestedAt: null, error: '   ' })
    expect(syncBadgeOf(b)).toEqual({ tone: 'red', label: 'Falhou' })
  })

  it('SYNCED não gera selo novo — null, para a célula ficar como está hoje', () => {
    const b = beneficiaryWithSync({ status: 'SYNCED', requestedAt: null, error: null })
    expect(syncBadgeOf(b)).toBeNull()
  })

  it('STALE não gera selo novo', () => {
    const b = beneficiaryWithSync({ status: 'STALE', requestedAt: null, error: null })
    expect(syncBadgeOf(b)).toBeNull()
  })

  it('ORPHANED não gera selo novo', () => {
    const b = beneficiaryWithSync({ status: 'ORPHANED', requestedAt: null, error: null })
    expect(syncBadgeOf(b)).toBeNull()
  })

  it('status null (beneficiário INTERNAL, nunca ingerido) não gera selo novo', () => {
    const b = beneficiaryWithSync({ status: null, requestedAt: null, error: null })
    expect(syncBadgeOf(b)).toBeNull()
  })
})

describe('hasPendingSync', () => {
  it('lista vazia não agenda refetch — a tela ainda não carregou nada', () => {
    expect(hasPendingSync([])).toBe(false)
  })

  it('uma linha PENDING basta para agendar o refetch', () => {
    expect(
      hasPendingSync([
        beneficiaryWithSync({ status: 'SYNCED', requestedAt: null, error: null }),
        beneficiaryWithSync({
          status: 'PENDING',
          requestedAt: '2026-01-01T00:00:00.000Z',
          error: null,
        }),
      ]),
    ).toBe(true)
  })

  it('sem nenhum PENDING não agenda nada — inclusive com CONFLICT na tela', () => {
    // CONFLICT é estado FINAL do write-through: o gav-tse já respondeu. Ficar
    // batendo no elo-api de 30 em 30s por causa dele seria poll para sempre.
    expect(
      hasPendingSync([
        beneficiaryWithSync({ status: 'CONFLICT', requestedAt: null, error: 'ALGUM_ERRO' }),
        beneficiaryWithSync({ status: 'SYNCED', requestedAt: null, error: null }),
        beneficiaryWithSync({ status: null, requestedAt: null, error: null }),
      ]),
    ).toBe(false)
  })
})
