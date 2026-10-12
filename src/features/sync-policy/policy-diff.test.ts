import { describe, expect, it } from 'vitest'
import { policyDiff } from './policy-diff'

const ROW = {
  status: 'ACTIVE',
  syncVouchers: true,
  sendIssuedEmail: false,
  syncFrom: '2026-05-29T03:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
}

describe('policyDiff (PP-345)', () => {
  it('sem linha gravada, tudo muda a partir de "não configurado"', () => {
    const diff = policyDiff(
      null,
      { status: 'ACTIVE', syncVouchers: true, sendIssuedEmail: false, syncFrom: ROW.syncFrom },
      'company',
    )
    expect(diff.map((c) => [c.label, c.from, c.to])).toEqual([
      ['Situação', 'não configurado', 'Ativa'],
      ['Sincronizar vouchers', 'não configurado', 'Sim'],
      ['Enviar e-mail na emissão', 'não configurado', 'Não'],
      ['Sincronizar a partir de', 'não configurado', '29/05/2026'],
    ])
  })

  it('só os campos que mudam', () => {
    const diff = policyDiff(
      ROW,
      { status: 'PAUSED', syncVouchers: true, sendIssuedEmail: false, syncFrom: ROW.syncFrom },
      'company',
    )
    expect(diff).toEqual([{ field: 'status', label: 'Situação', from: 'Ativa', to: 'Pausada' }])
  })

  it('unidade passando a herdar a data', () => {
    const diff = policyDiff(
      ROW,
      { status: 'ACTIVE', syncVouchers: true, sendIssuedEmail: false },
      'unit',
    )
    expect(diff).toEqual([
      {
        field: 'syncFrom',
        label: 'Sincronizar a partir de',
        from: '29/05/2026',
        to: 'herda da empresa',
      },
    ])
  })

  it('nada muda → lista vazia', () => {
    expect(
      policyDiff(
        ROW,
        { status: 'ACTIVE', syncVouchers: true, sendIssuedEmail: false, syncFrom: ROW.syncFrom },
        'company',
      ),
    ).toEqual([])
  })
})
