import { describe, expect, it } from 'vitest'
import {
  TIMELINE_KIND_LABELS,
  describeActor,
  describeTimelineItem,
  isSuperseded,
} from './timeline-labels'
import type { TimelineItem, TimelineKind } from './types/voucher.types'

const base = {
  occurredAt: '2026-10-01T10:00:00.000Z',
  recordedAt: null,
  actor: null,
  establishmentId: null,
  method: null,
  offline: null,
  outcome: null,
  reason: null,
  details: null,
  superseded: false,
}
const item = (kind: TimelineKind, extra: Partial<TimelineItem> = {}): TimelineItem => ({
  ...base,
  kind,
  ...extra,
})

describe('timeline-labels', () => {
  it('cada tipo tem rótulo', () => {
    const kinds: TimelineKind[] = [
      'ISSUED',
      'READ',
      'RESERVED',
      'CONSUMED',
      'CONSUMPTION_REATTRIBUTED',
      'REVERTED',
      'EXPIRED',
      'CANCELLED',
      'REJECTED',
    ]
    for (const k of kinds) expect(TIMELINE_KIND_LABELS[k]).toBeTruthy()
  })
  it('CANCELLED por estorno no TSE', () => {
    expect(describeTimelineItem(item('CANCELLED', { reason: 'TSE_REVERSED' }))).toBe(
      'Cancelado — estornado no TSE',
    )
  })
  it('REJECTED por expirado', () => {
    expect(describeTimelineItem(item('REJECTED', { outcome: 'EXPIRED' }))).toBe(
      'Recusado — expirado',
    )
  })
  it('sem detalhe usa só o rótulo', () => {
    expect(describeTimelineItem(item('ISSUED'))).toBe('Emitido')
  })

  it('SUCCESS não vira sufixo', () => {
    expect(describeTimelineItem(item('READ', { outcome: 'SUCCESS' }))).toBe('Lido')
    expect(describeTimelineItem(item('CONSUMED', { outcome: 'SUCCESS' }))).toBe('Consumido')
  })
  it.each([
    ['ALREADY_CONSUMED', 'já consumido'],
    ['EXPIRED', 'expirado'],
    ['WRONG_ESTABLISHMENT', 'estabelecimento incorreto'],
    ['UNKNOWN_CODE', 'código desconhecido'],
    ['BLOCKED', 'bloqueado'],
  ])('outcome %s', (outcome, texto) => {
    expect(describeTimelineItem(item('REJECTED', { outcome }))).toBe(`Recusado — ${texto}`)
  })
  it.each([
    ['TSE_REVERSED', 'estornado no TSE'],
    ['TSE_INVALIDATED', 'invalidado no TSE'],
    ['TSE_DELETED', 'removido no TSE'],
  ])('reason %s', (reason, texto) => {
    expect(describeTimelineItem(item('CANCELLED', { reason }))).toBe(`Cancelado — ${texto}`)
  })
  it('REVERTED mostra o motivo em português, não o código cru TTL_EXPIRED', () => {
    expect(describeTimelineItem(item('REVERTED', { reason: 'TTL_EXPIRED' }))).toBe(
      'Revertido — a reserva expirou',
    )
  })
  it('código desconhecido aparece cru e kind desconhecido não quebra', () => {
    expect(describeTimelineItem(item('REJECTED', { outcome: 'NOVO_CODIGO' }))).toBe(
      'Recusado — NOVO_CODIGO',
    )
    expect(describeTimelineItem(item('FUTURO' as TimelineKind))).toBe('FUTURO')
  })
})

describe('consumo substituído (ADR-0011)', () => {
  it('CONSUMED com superseded: true lê "Consumo substituído"; o vigente segue "Consumido"', () => {
    expect(describeTimelineItem(item('CONSUMED', { superseded: true }))).toBe('Consumo substituído')
    expect(describeTimelineItem(item('CONSUMED', { superseded: false }))).toBe('Consumido')
  })
  it('só CONSUMED pode ser substituído: a marca em outro kind não muda o rótulo', () => {
    expect(isSuperseded(item('REJECTED', { superseded: true }))).toBe(false)
    expect(describeTimelineItem(item('REJECTED', { superseded: true }))).toBe('Recusado')
  })
  it('API antiga, item sem o campo: tratado como não substituído', () => {
    const { superseded: _omit, ...semCampo } = item('CONSUMED')
    const antigo = semCampo as unknown as TimelineItem
    expect(isSuperseded(antigo)).toBe(false)
    expect(describeTimelineItem(antigo)).toBe('Consumido')
  })
})

describe('describeActor', () => {
  it('nome em branco ou ausente vira "Usuário não identificado", com o id no title', () => {
    for (const name of [null, '', '   ']) {
      expect(describeActor({ id: 'u1', name })).toEqual({
        text: 'Usuário não identificado',
        title: 'u1',
      })
    }
    expect(describeActor({ id: 'u1', name: 'Ana' })).toEqual({ text: 'Ana' })
  })
})
