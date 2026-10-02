import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { VoucherTseCard } from './VoucherTseCard'
import type { TseState, VoucherTseInfo } from '../types/voucher.types'

const REQ = '2026-09-20T10:00:00.000Z'
const SET = '2026-09-20T10:05:00.000Z'

type Write = NonNullable<VoucherTseInfo['issuanceWrite']>
type Writeback = NonNullable<VoucherTseInfo['consumptionWriteback']>

const write = (o: Partial<Write>): Write => ({
  requestedAt: REQ,
  settledAt: null,
  applied: null,
  tseId: null,
  error: null,
  skippedReason: null,
  ...o,
})
const writeback = (o: Partial<Writeback>): Writeback => ({
  requestedAt: REQ,
  settledAt: null,
  applied: null,
  error: null,
  ...o,
})

function renderCard(state: TseState, o: Partial<VoucherTseInfo>) {
  render(
    <VoucherTseCard
      info={{ state, source: null, issuanceWrite: null, consumptionWriteback: null, ...o }}
    />,
  )
}

const has = (t: string) => screen.queryByText(t) !== null

describe('VoucherTseCard — emissão', () => {
  it('liquidada e aplicada (WRITTEN): "Emissão concluída"', () => {
    renderCard('WRITTEN', { issuanceWrite: write({ settledAt: SET, applied: true }) })
    expect(has('Gravado no TSE')).toBe(true)
    expect(has('Emissão solicitada')).toBe(true)
    expect(has('Emissão concluída')).toBe(true)
    expect(has('Emissão não aplicada')).toBe(false)
  })

  it('liquidada sem aplicar e sem erro (FAILED): "Emissão não aplicada", nunca "concluída"', () => {
    renderCard('FAILED', { issuanceWrite: write({ settledAt: SET, applied: false }) })
    expect(has('Falhou')).toBe(true)
    expect(has('Emissão não aplicada')).toBe(true)
    expect(has('Emissão concluída')).toBe(false)
  })

  it('com erro (FAILED): erro e "não aplicada"', () => {
    renderCard('FAILED', {
      issuanceWrite: write({ settledAt: SET, applied: false, error: 'timeout' }),
    })
    expect(has('Erro na emissão')).toBe(true)
    expect(has('Emissão não aplicada')).toBe(true)
    expect(has('Emissão concluída')).toBe(false)
  })

  it('não enviada (SKIPPED): só o motivo, sem "concluída" nem "não aplicada"', () => {
    renderCard('SKIPPED', {
      issuanceWrite: write({ settledAt: SET, applied: false, skippedReason: 'SEM_UNIDADE' }),
    })
    expect(has('Emissão não enviada')).toBe(true)
    expect(has('Emissão concluída')).toBe(false)
    expect(has('Emissão não aplicada')).toBe(false)
  })

  it('aberta (PENDING): só "Emissão solicitada"', () => {
    renderCard('PENDING', { issuanceWrite: write({}) })
    expect(has('Pendente')).toBe(true)
    expect(has('Emissão solicitada')).toBe(true)
    expect(has('Emissão concluída')).toBe(false)
    expect(has('Emissão não aplicada')).toBe(false)
  })

  it('liquidada sem `applied` (resposta antiga): "Emissão encerrada", sem afirmar resultado', () => {
    renderCard('PENDING', { issuanceWrite: write({ settledAt: SET }) })
    expect(has('Emissão encerrada')).toBe(true)
    expect(has('Emissão concluída')).toBe(false)
  })
})

describe('VoucherTseCard — baixa', () => {
  it('aplicada: "Baixa concluída"', () => {
    renderCard('MIRRORED', { consumptionWriteback: writeback({ settledAt: SET, applied: true }) })
    expect(has('Baixa solicitada')).toBe(true)
    expect(has('Baixa concluída')).toBe(true)
    expect(has('Baixa não aplicada')).toBe(false)
  })

  it('liquidada sem aplicar (ex.: o TSE já tinha baixado): "Baixa não aplicada"', () => {
    renderCard('MIRRORED', {
      consumptionWriteback: writeback({ settledAt: SET, applied: false }),
    })
    expect(has('Baixa não aplicada')).toBe(true)
    expect(has('Baixa concluída')).toBe(false)
  })

  it('aberta: só "Baixa solicitada"', () => {
    renderCard('MIRRORED', { consumptionWriteback: writeback({}) })
    expect(has('Baixa solicitada')).toBe(true)
    expect(has('Baixa concluída')).toBe(false)
    expect(has('Baixa não aplicada')).toBe(false)
  })

  it('com erro: "Erro na baixa" e nada de "concluída"', () => {
    renderCard('MIRRORED', {
      consumptionWriteback: writeback({ settledAt: SET, applied: false, error: 'x' }),
    })
    expect(has('Erro na baixa')).toBe(true)
    expect(has('Baixa concluída')).toBe(false)
  })
})
