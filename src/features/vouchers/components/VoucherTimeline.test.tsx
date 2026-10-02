import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { VoucherTimeline } from './VoucherTimeline'
import type { TimelineKind } from '../types/voucher.types'

const BASE = {
  occurredAt: '2026-10-01T10:00:00.000Z',
  recordedAt: null,
  establishmentId: null,
  offline: null,
  outcome: null,
  reason: null,
  details: null,
  superseded: false,
}

describe('VoucherTimeline', () => {
  it('método com rótulo legível e ator sem nome sem UUID cru', () => {
    render(
      <VoucherTimeline
        timeline={{
          truncated: false,
          items: [
            { ...BASE, kind: 'CONSUMED', actor: { id: 'uuid-123', name: null }, method: 'QR' },
          ],
        }}
      />,
    )
    expect(screen.getByText(/QR Code/)).toBeInTheDocument()
    const who = screen.getByText(/Usuário não identificado/)
    expect(who).toHaveAttribute('title', 'uuid-123')
    expect(screen.queryByText(/uuid-123/)).toBeNull()
  })

  it('kind desconhecido não derruba a lista', () => {
    render(
      <VoucherTimeline
        timeline={{
          truncated: false,
          items: [
            {
              kind: 'FUTURO' as TimelineKind,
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
            },
          ],
        }}
      />,
    )
    expect(screen.getByText('FUTURO')).toBeInTheDocument()
  })

  it('CONSUMED substituído tem rótulo e explicação em texto, distinto do vigente', () => {
    render(
      <VoucherTimeline
        timeline={{
          truncated: false,
          items: [
            { ...BASE, kind: 'CONSUMED', actor: { id: 'a', name: 'Davi' }, method: 'QR' },
            {
              ...BASE,
              kind: 'CONSUMED',
              occurredAt: '2026-10-01T10:05:00.000Z',
              actor: { id: 'b', name: 'Carla' },
              method: 'CODE',
              superseded: true,
            },
          ],
        }}
      />,
    )
    const [vigente, substituido] = screen.getAllByRole('listitem')
    expect(vigente.textContent).toContain('Consumido')
    expect(vigente.textContent).not.toMatch(/substituído|não é o consumo vigente/i)
    expect(vigente).not.toHaveAttribute('data-superseded')
    expect(substituido.textContent).toContain('Consumo substituído')
    expect(substituido.textContent).toMatch(/não é o consumo vigente/i)
    expect(substituido).toHaveAttribute('data-superseded', 'true')
  })

  it('truncada: aviso de lista parcial sem prometer 500 nem dizer que só falta o que é anterior', () => {
    render(
      <VoucherTimeline
        timeline={{
          truncated: true,
          items: [{ ...BASE, kind: 'ISSUED', actor: null, method: null }],
        }}
      />,
    )
    const aviso = screen.getByText(/Lista parcial/)
    expect(aviso.textContent).toMatch(/eventos mais recentes/)
    expect(aviso.textContent).toMatch(/marcos do voucher \(emissão, expiração, cancelamento\)/)
    expect(aviso.textContent).toMatch(/consumo vigente/)
    expect(aviso.textContent).not.toMatch(/500/)
    expect(aviso.textContent).not.toMatch(/anteriores a estes/)
  })

  it('sem truncar: nenhum aviso de lista parcial', () => {
    render(
      <VoucherTimeline
        timeline={{
          truncated: false,
          items: [{ ...BASE, kind: 'ISSUED', actor: null, method: null }],
        }}
      />,
    )
    expect(screen.queryByText(/Lista parcial/)).toBeNull()
  })

  it('mantém a ordem da API, mesmo com marcos mais antigos que os outros itens', () => {
    // Lista truncada: a janela recente vem com os marcos fixados (ISSUED e o
    // consumo vigente, bem mais antigos) onde a API os pôs. A Web não reordena.
    const items = [
      { ...BASE, kind: 'READ' as const, occurredAt: '2026-10-01T12:00:00.000Z' },
      { ...BASE, kind: 'ISSUED' as const, occurredAt: '2026-01-01T10:00:00.000Z' },
      { ...BASE, kind: 'REJECTED' as const, occurredAt: '2026-10-01T13:00:00.000Z' },
      { ...BASE, kind: 'CONSUMED' as const, occurredAt: '2026-02-01T10:00:00.000Z' },
    ].map((i) => ({ ...i, actor: null, method: null }))
    render(<VoucherTimeline timeline={{ truncated: true, items }} />)
    const rotulos = screen
      .getAllByRole('listitem')
      .map((li) => li.querySelector('p')?.textContent ?? '')
    expect(rotulos[0]).toMatch(/^Lido/)
    expect(rotulos[1]).toMatch(/^Emitido/)
    expect(rotulos[2]).toMatch(/^Recusad/)
    expect(rotulos[3]).toMatch(/^Consumido/)
  })

  it('CONSUMED sem ator e MANUAL lê "Baixa no TSE"; MANUAL com operador segue "Manual"', () => {
    render(
      <VoucherTimeline
        timeline={{
          truncated: false,
          items: [
            { ...BASE, kind: 'CONSUMED', actor: null, method: 'MANUAL', offline: false },
            { ...BASE, kind: 'CONSUMED', actor: { id: 'g', name: 'Gil' }, method: 'MANUAL' },
          ],
        }}
      />,
    )
    const [baixa, balcao] = screen.getAllByRole('listitem')
    expect(baixa.textContent).toContain('Baixa no TSE')
    expect(baixa.textContent).not.toContain('Manual')
    expect(balcao.textContent).toContain('Manual')
    expect(balcao.textContent).not.toContain('Baixa no TSE')
  })
})
