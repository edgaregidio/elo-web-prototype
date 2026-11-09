import { describe, expect, it } from 'vitest'
import {
  closingDateOf,
  closingDayLabel,
  historyChangeLabel,
  historyEntryLines,
  scheduledChangeLabel,
  sendInvoiceHref,
} from './statement-windows'
import type { StatementWindow, StatementWindowStatement } from './types/statement-window.types'

function statement(overrides: Partial<StatementWindowStatement> = {}): StatementWindowStatement {
  return {
    statementId: 'st-1',
    salesUnit: { id: 'su-1', name: 'GRAMADO - DIA' },
    company: { id: 'co-1', name: 'GAV SPE Gramado', acronym: 'GAV-GR', document: '11222333000181' },
    status: 'PENDING_ATTACHMENT',
    hasAttachment: false,
    ...overrides,
  }
}

function closingWindow(overrides: Partial<StatementWindow> = {}): StatementWindow {
  return {
    establishmentId: 'est-1',
    name: 'LUGANO',
    statementClosingDay: null,
    pendingClosingDay: null,
    effectiveFrom: null,
    currentPeriod: '2026-10',
    nextStatementCloseAt: '2026-11-01T00:00:00.000Z',
    billingCompany: null,
    situation: 'AWAITING_INVOICE',
    lastClosedPeriod: {
      period: '2026-09',
      closedAt: '2026-10-01T03:00:00.000Z',
      statements: [statement()],
    },
    ...overrides,
  }
}

describe('closingDayLabel', () => {
  it('null é o último dia do mês', () => {
    expect(closingDayLabel(null)).toBe('Último dia do mês')
    expect(closingDayLabel(20)).toBe('Dia 20')
  })
})

describe('closingDateOf', () => {
  it('mostra o último dia DENTRO da janela, não o fim exclusivo', () => {
    // Dia 20: a janela termina às 00:00 UTC do dia 21.
    expect(closingDateOf('2026-10-21T00:00:00.000Z')).toBe('20/10/2026')
    // Último dia do mês.
    expect(closingDateOf('2026-11-01T00:00:00.000Z')).toBe('31/10/2026')
  })
})

describe('scheduledChangeLabel', () => {
  it('sem troca agendada é null', () => {
    expect(scheduledChangeLabel({ pendingClosingDay: null, effectiveFrom: null })).toBeNull()
  })

  it('descreve o dia novo e o período em que passa a valer', () => {
    expect(scheduledChangeLabel({ pendingClosingDay: 20, effectiveFrom: '2026-11' })).toBe(
      'Dia 20 a partir de Novembro/2026',
    )
    // Troca PARA o último dia do mês: `pendingClosingDay` nulo, `effectiveFrom` preenchido.
    expect(scheduledChangeLabel({ pendingClosingDay: null, effectiveFrom: '2026-12' })).toBe(
      'Último dia do mês a partir de Dezembro/2026',
    )
  })
})

describe('sendInvoiceHref', () => {
  it('um extrato pendente leva à página dele com o envio aberto', () => {
    expect(sendInvoiceHref(closingWindow())).toBe(
      '/financeiro/extratos/est-1/2026-09?extrato=st-1&nf=enviar',
    )
  })

  it('NF recusada também conta como pendente', () => {
    const w = closingWindow({
      lastClosedPeriod: {
        period: '2026-09',
        closedAt: null,
        statements: [statement({ status: 'REJECTED' })],
      },
    })
    expect(sendInvoiceHref(w)).toBe('/financeiro/extratos/est-1/2026-09?extrato=st-1&nf=enviar')
  })

  it('com vários extratos no mês e um só pendente, aponta para ESSE extrato', () => {
    const w = closingWindow({
      lastClosedPeriod: {
        period: '2026-09',
        closedAt: null,
        statements: [
          statement({ statementId: 'st-1', status: 'APPROVED', hasAttachment: true }),
          statement({ statementId: 'st-2', salesUnit: { id: 'su-2', name: 'GRAMADO - NOITE' } }),
        ],
      },
    })
    expect(sendInvoiceHref(w)).toBe('/financeiro/extratos/est-1/2026-09?extrato=st-2&nf=enviar')
  })

  it('NF já anexada e não enviada: leva ao extrato sem abrir o envio', () => {
    const w = closingWindow({
      lastClosedPeriod: {
        period: '2026-09',
        closedAt: null,
        statements: [statement({ status: 'REJECTED', hasAttachment: true })],
      },
    })
    expect(sendInvoiceHref(w)).toBe('/financeiro/extratos/est-1/2026-09?extrato=st-1')
  })

  it('mais de um extrato pendente (um por sala) leva ao Fechamento mensal filtrado', () => {
    const w = closingWindow({
      lastClosedPeriod: {
        period: '2026-09',
        closedAt: null,
        statements: [
          statement(),
          statement({ statementId: 'st-2', salesUnit: { id: 'su-2', name: 'GRAMADO - NOITE' } }),
          statement({ statementId: 'st-3', status: 'APPROVED', hasAttachment: true }),
        ],
      },
    })
    expect(sendInvoiceHref(w)).toBe('/financeiro/fechamento?period=2026-09&establishment=est-1')
  })

  it('sem período fechado ou sem pendência não há atalho', () => {
    expect(sendInvoiceHref(closingWindow({ lastClosedPeriod: null }))).toBeNull()
    expect(
      sendInvoiceHref(
        closingWindow({
          lastClosedPeriod: {
            period: '2026-09',
            closedAt: null,
            statements: [statement({ status: 'SUBMITTED', hasAttachment: true })],
          },
        }),
      ),
    ).toBeNull()
  })
})

describe('historyChangeLabel', () => {
  it('mostra o dia de antes e o de depois', () => {
    expect(
      historyChangeLabel({
        changedAt: '2026-10-20T12:00:00.000Z',
        changedBy: { id: 'u1', name: 'Fin' },
        change: 'SCHEDULED',
        from: null,
        to: 20,
        effectiveFrom: '2026-11',
      }),
    ).toBe('Último dia do mês → Dia 20')
  })
})

describe('historyEntryLines (PP-355)', () => {
  const base = {
    changedAt: '2026-10-08T15:00:00.000Z',
    changedBy: { id: 'u1', name: 'Ana' },
    from: 20,
    to: 20,
    effectiveFrom: '2026-10',
  }

  it('encerramento antecipado não aparece como troca de dia', () => {
    const lines = historyEntryLines({
      ...base,
      change: 'CLOSED_EARLY',
      earlyClose: {
        period: '2026-10',
        endDate: '2026-10-08',
        originalEndDate: '2026-10-20',
        reason: 'Parceiro fechou a operação',
      },
    })
    expect(lines.title).toBe('Outubro/2026 encerrado antes do dia')
    expect(lines.detail).toBe(
      'Encerrado em 08/10/2026 (fecharia em 20/10/2026) · Parceiro fechou a operação',
    )
  })

  it('troca agendada e cancelamento seguem como antes', () => {
    expect(historyEntryLines({ ...base, change: 'SCHEDULED', from: null }).title).toBe(
      'Último dia do mês → Dia 20',
    )
    expect(historyEntryLines({ ...base, change: 'SCHEDULE_CANCELLED' }).title).toBe(
      'Troca agendada cancelada',
    )
  })
})
