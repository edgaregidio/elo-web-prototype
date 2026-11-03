import { describe, expect, it } from 'vitest'
import { normalizeScan } from './normalize-scan'

const QR = 'eyJ2IjoxLCJpZCI6ImFiYyJ9.c2lnbmF0dXJlX3ZhbHVl-_'

describe('normalizeScan', () => {
  it.each(['\n', '\t', '\r\n', '  ', ' \t'])('tira o sufixo %j do QR e o devolve íntegro', (suffix) => {
    expect(normalizeScan(`${suffix}${QR}${suffix}`)).toEqual({
      ok: true,
      scan: { method: 'QR', qr_payload: QR },
    })
  })

  it('não altera a caixa do QR', () => {
    expect(normalizeScan(QR)).toMatchObject({ scan: { qr_payload: QR } })
  })

  it('recusa QR com mais de 2048 caracteres', () => {
    expect(normalizeScan(`${'a'.repeat(2048)}.b`)).toEqual({ ok: false })
  })

  it('recusa ponto com partes que não são base64url', () => {
    expect(normalizeScan('abc.d e')).toEqual({ ok: false })
    expect(normalizeScan('a.b.c')).toEqual({ ok: false })
    expect(normalizeScan('.abc')).toEqual({ ok: false })
  })

  it('classifica código de 6 posições e sobe para caixa alta', () => {
    expect(normalizeScan(' k7m2qx\n')).toEqual({ ok: true, scan: { method: 'CODE', code: 'K7M2QX' } })
  })

  it('recusa código fora do alfabeto ou do tamanho', () => {
    for (const raw of ['K7M2Q', 'K7M2QXA', 'K7M2O1', '', '   ']) {
      expect(normalizeScan(raw)).toEqual({ ok: false })
    }
  })
})
