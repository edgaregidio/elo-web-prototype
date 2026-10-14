import { describe, expect, it } from 'vitest'
import {
  BATCH_ACTIONS,
  CLOSING_STAGES,
  NOT_CLOSED_STAGE_KEY,
  STATEMENT_BATCH_LIMIT,
  approvalBlockersFor,
  availabilityFor,
  daysSince,
  detailedStatementPath,
  formatCnpj,
  formatDaysSince,
  previousMonth,
  rejectionOf,
  rowActionsEmptyMessage,
  rowActionsFor,
  summarizeStages,
} from './monthly-closing'
import type { PermissionFlag } from '../auth/permissions/permissions.catalog'
import { STATEMENT_STATUSES } from './types/statement.types'
import type { StatementListItem, StatementStatus } from './types/statement.types'

function statement(overrides: Partial<StatementListItem> = {}): StatementListItem {
  return {
    id: overrides.id ?? 'st-1',
    establishment: { id: 'est-1', name: 'Padaria', city: 'Goiânia' },
    period: '2026-08',
    status: 'IN_REVIEW',
    consumedCount: 3,
    exceptionsApprovedCount: 0,
    totalDueCents: 10_000,
    statusChangedAt: '2026-09-01T12:00:00.000Z',
    hasAttachment: true,
    billedTo: { companyId: 'co-1', name: 'GAV SPE', cnpj: '11222333000181' },
    billedToSource: 'ESTABLISHMENT',
    ...overrides,
  }
}

describe('previousMonth', () => {
  it('é o mês anterior ao corrente', () => {
    expect(previousMonth(new Date(2026, 7, 15))).toBe('2026-07')
  })

  it('atravessa a virada do ano', () => {
    // O caso que um `month - 1` ingênuo erra: janeiro volta para dezembro do
    // ano ANTERIOR, não para o mês -1 do mesmo ano.
    expect(previousMonth(new Date(2026, 0, 3))).toBe('2025-12')
  })

  it('preenche o mês com dois dígitos', () => {
    // `2026-9` não é um valor válido para `<input type="month">` e o campo
    // apareceria vazio — um bug que só se vê em setembro.
    expect(previousMonth(new Date(2026, 9, 1))).toBe('2026-09')
  })
})

describe('summarizeStages', () => {
  it('conta e soma por etapa, e devolve as etapas mesmo vazias', () => {
    const rows = [
      statement({ id: 'a', status: 'IN_REVIEW', totalDueCents: 1000 }),
      statement({ id: 'b', status: 'IN_REVIEW', totalDueCents: 2500 }),
      statement({ id: 'c', status: 'PAID', totalDueCents: 700 }),
    ]

    const summary = summarizeStages(rows)

    // Toda etapa aparece, com zero quando não há nada — e o cartão de "Não
    // fechados" na frente delas: um resumo que some muda de largura a cada
    // mês e o operador perde a referência visual.
    expect(summary).toHaveLength(CLOSING_STAGES.length + 1)
    expect(summary.find((s) => s.status === 'IN_REVIEW')).toMatchObject({
      count: 2,
      totalCents: 3500,
    })
    expect(summary.find((s) => s.status === 'PAID')).toMatchObject({
      count: 1,
      totalCents: 700,
    })
    expect(summary.find((s) => s.status === 'APPROVED')).toMatchObject({
      count: 0,
      totalCents: 0,
    })
  })

  it('não resume OPEN nem CLOSED como etapa — ficam no cartão à parte', () => {
    const statuses = CLOSING_STAGES.map((s) => s.status)
    expect(statuses).not.toContain('OPEN')
    expect(statuses).not.toContain('CLOSED')
  })

  it('"Não fechados" soma OPEN e CLOSED do período — o fechamento que divergiu', () => {
    const rows = [
      statement({ id: 'a', status: 'OPEN', totalDueCents: 500 }),
      statement({ id: 'b', status: 'CLOSED', totalDueCents: 300 }),
      statement({ id: 'c', status: 'IN_REVIEW', totalDueCents: 999 }),
    ]

    const summary = summarizeStages(rows)
    const notClosed = summary.find((s) => s.status === NOT_CLOSED_STAGE_KEY)

    expect(notClosed).toMatchObject({ label: 'Não fechados', count: 2, totalCents: 800 })
    expect(notClosed?.statuses).toEqual(['OPEN', 'CLOSED'])
    // É o primeiro cartão: em destaque, na frente das etapas do fluxo.
    expect(summary[0].status).toBe(NOT_CLOSED_STAGE_KEY)
  })
})

describe('availabilityFor', () => {
  it('libera a ação quando TODOS estão no status de origem', () => {
    const selected = [statement({ id: 'a' }), statement({ id: 'b' })]
    expect(availabilityFor('APPROVE', selected)).toEqual({ enabled: true, reason: '' })
  })

  it('bloqueia a seleção mista e diz por quê', () => {
    const selected = [statement({ id: 'a' }), statement({ id: 'b', status: 'PAID' })]

    const availability = availabilityFor('APPROVE', selected)

    expect(availability.enabled).toBe(false)
    // O motivo nomeia o status que atrapalha e o status de origem da ação —
    // sem os dois o operador não sabe se tira o item ou troca de ação.
    expect(availability.reason).toContain('"Pago"')
    expect(availability.reason).toContain('"Em análise"')
  })

  it('nunca mostra o valor cru do status da API ao operador', () => {
    for (const { action } of BATCH_ACTIONS) {
      const selected = [
        statement({ id: 'a', status: 'OPEN' }),
        statement({ id: 'b', status: 'PENDING_ATTACHMENT' }),
        statement({ id: 'c', status: 'REJECTED' }),
      ]
      // `IN_REVIEW`, `PAID`… — nenhum enum cru (palavras em caixa alta de 4+ letras).
      const rawEnum = /\b[A-Z]+(_[A-Z]+)+\b|\b[A-Z]{4,}\b/
      expect(availabilityFor(action, selected).reason).not.toMatch(rawEnum)
    }
  })

  it('bloqueia a seleção vazia', () => {
    expect(availabilityFor('APPROVE', []).enabled).toBe(false)
  })

  it('bloqueia acima do teto do lote, citando o teto', () => {
    const selected = Array.from({ length: STATEMENT_BATCH_LIMIT + 1 }, (_, i) =>
      statement({ id: `st-${i}` }),
    )

    const availability = availabilityFor('APPROVE', selected)

    expect(availability.enabled).toBe(false)
    expect(availability.reason).toContain(String(STATEMENT_BATCH_LIMIT))
  })

  it('cada ação do lote tem uma origem declarada', () => {
    // Uma ação sem linha na tabela espelho ficaria PERMANENTEMENTE
    // desabilitada e ninguém notaria — o botão simplesmente nunca acende.
    for (const { action } of BATCH_ACTIONS) {
      const selected = [statement({ id: 'a', status: 'OPEN' })]
      expect(availabilityFor(action, selected).reason).toContain('só vale a partir de')
    }
  })
})

describe('rowActionsFor', () => {
  const tudo = () => true
  const acoes = (status: StatementStatus, can: (flag: PermissionFlag) => boolean = tudo) =>
    rowActionsFor({ status }, can).map((option) => option.action)

  it('oferece só o que o status do extrato permite', () => {
    expect(acoes('SUBMITTED')).toEqual(['START_REVIEW'])
    expect(acoes('IN_REVIEW')).toEqual(['APPROVE', 'REJECT'])
    expect(acoes('APPROVED')).toEqual(['MARK_PAID'])
  })

  it('status sem ação de revisão não oferece nenhuma', () => {
    for (const status of ['OPEN', 'CLOSED', 'PENDING_ATTACHMENT', 'REJECTED', 'PAID'] as const) {
      expect(acoes(status)).toEqual([])
    }
  })

  it('concorda com o lote: a ação aparece no menu exatamente quando o lote a habilita', () => {
    // Uma tabela só de legalidade. Se o menu e o botão do lote divergissem, o
    // operador veria uma ação num lugar e a recusa no outro.
    for (const status of STATEMENT_STATUSES) {
      for (const { action } of BATCH_ACTIONS) {
        const noMenu = acoes(status).includes(action)
        const noLote = availabilityFor(action, [statement({ status })]).enabled
        expect(noMenu).toBe(noLote)
      }
    }
  })

  it('esconde a ação cuja permissão o usuário não detém', () => {
    expect(acoes('IN_REVIEW', () => false)).toEqual([])
    const pedidas: PermissionFlag[] = []
    acoes('IN_REVIEW', (flag) => {
      pedidas.push(flag)
      return true
    })
    // A permissão é perguntada por AÇÃO, com a flag que o servidor cobra.
    expect(pedidas).toEqual(['canReviewStatements', 'canReviewStatements'])
  })
})

describe('rowActionsEmptyMessage', () => {
  it('culpa o status só quando o status de fato não admite ação', () => {
    for (const status of ['OPEN', 'CLOSED', 'PENDING_ATTACHMENT', 'REJECTED', 'PAID'] as const) {
      expect(rowActionsEmptyMessage({ status })).toBe('Nenhuma ação disponível neste status.')
    }
  })

  it('status com ação e menu vazio é falta de permissão, não do status', () => {
    // Inclui a janela em que o catálogo de permissões ainda não carregou.
    for (const status of ['SUBMITTED', 'IN_REVIEW', 'APPROVED'] as const) {
      expect(rowActionsFor({ status }, () => false)).toEqual([])
      expect(rowActionsEmptyMessage({ status })).not.toMatch(/status/)
    }
  })
})

describe('rejectionOf', () => {
  const rejeitado = (overrides: Partial<StatementListItem> = {}) =>
    statement({ status: 'REJECTED', reason: 'nota ilegível', ...overrides })

  it('devolve o motivo de um extrato rejeitado', () => {
    expect(rejectionOf(rejeitado())).toEqual({ reason: 'nota ilegível' })
  })

  it('segue a precedência de rejectionReasonOf: reason antes de rejectionReason', () => {
    expect(rejectionOf(rejeitado({ reason: 'novo', rejectionReason: 'antigo' }))?.reason).toBe(
      'novo',
    )
    expect(rejectionOf(rejeitado({ reason: null, rejectionReason: 'antigo' }))?.reason).toBe(
      'antigo',
    )
  })

  it('o campo ausente, nulo ou em branco não é motivo', () => {
    // Uma API que ainda não devolve o motivo na lista: a linha fica como era.
    expect(rejectionOf(rejeitado({ reason: undefined }))).toBeNull()
    expect(rejectionOf(rejeitado({ reason: null }))).toBeNull()
    expect(rejectionOf(rejeitado({ reason: '   ' }))).toBeNull()
  })

  it('extrato que não está rejeitado não tem motivo, mesmo com o campo preenchido', () => {
    for (const status of STATEMENT_STATUSES.filter((s) => s !== 'REJECTED')) {
      expect(rejectionOf(rejeitado({ status }))).toBeNull()
    }
  })

  it('quem rejeitou e quando acompanham o motivo quando a API os informa', () => {
    expect(
      rejectionOf(
        rejeitado({
          rejectedAt: '2026-09-02T12:00:00.000Z',
          rejectedBy: { id: 'u-1', name: 'Ana Financeiro' },
        }),
      ),
    ).toEqual({
      reason: 'nota ilegível',
      rejectedAt: '2026-09-02T12:00:00.000Z',
      rejectedByName: 'Ana Financeiro',
    })
    // Quem rejeitou sem nome não vira um id na tela.
    expect(rejectionOf(rejeitado({ rejectedBy: { id: 'u-1' } }))).toEqual({
      reason: 'nota ilegível',
    })
  })

  it('`reason` vence o campo legado, como na página do parceiro', () => {
    expect(rejectionOf(rejeitado({ reason: 'novo', rejectionReason: 'antigo' }))?.reason).toBe(
      'novo',
    )
    expect(rejectionOf(rejeitado({ reason: undefined, rejectionReason: 'antigo' }))?.reason).toBe(
      'antigo',
    )
  })
})

describe('approvalBlockersFor', () => {
  it('não bloqueia um extrato completo', () => {
    expect(approvalBlockersFor(statement())).toEqual([])
  })

  it('bloqueia sem nota fiscal', () => {
    expect(approvalBlockersFor(statement({ hasAttachment: false }))).toEqual(['sem nota fiscal'])
  })

  it('bloqueia sem CNPJ de faturamento', () => {
    expect(approvalBlockersFor(statement({ billedTo: null }))).toEqual(['sem CNPJ de faturamento'])
  })

  it('NÃO bloqueia quando o servidor não mandou o campo do anexo', () => {
    // `undefined` é "não sei", não "não tem". Tratá-los igual travaria toda
    // aprovação contra um servidor que ainda não expõe o campo — a tela
    // pararia inteira por uma informação que nunca chegou.
    const { hasAttachment: _omit, ...withoutField } = statement()
    expect(approvalBlockersFor(withoutField as StatementListItem)).toEqual([])
  })

  it('NÃO bloqueia quando o servidor não mandou o campo do CNPJ faturado', () => {
    // Mesma regra do anexo: `undefined` é "não sei", só o `null` EXPLÍCITO é
    // "não há CNPJ". `== null` casaria os dois e bloquearia a aprovação toda
    // vez que a resposta (lista ou fallback do detalhe) viesse sem o campo.
    const { billedTo: _omit, ...withoutField } = statement()
    expect(approvalBlockersFor(withoutField as StatementListItem)).toEqual([])
  })

  it('acumula os dois', () => {
    expect(approvalBlockersFor(statement({ hasAttachment: false, billedTo: null }))).toEqual([
      'sem nota fiscal',
      'sem CNPJ de faturamento',
    ])
  })
})

describe('daysSince / formatDaysSince', () => {
  const now = new Date(2026, 8, 10, 12, 0, 0)

  it('conta dias inteiros desde o ISO até agora', () => {
    expect(daysSince('2026-09-07T12:00:00.000Z', now)).toBe(3)
  })

  it('nunca fica negativo — um relógio adiantado não vira "parado há -2 dias"', () => {
    expect(daysSince('2026-09-15T12:00:00.000Z', now)).toBe(0)
  })

  it('"hoje" no dia da própria mudança, nunca "há 0 dias"', () => {
    expect(formatDaysSince('2026-09-10T08:00:00.000Z', now)).toBe('hoje')
  })

  it('singular para um dia, plural para o resto', () => {
    expect(formatDaysSince('2026-09-09T12:00:00.000Z', now)).toBe('há 1 dia')
    expect(formatDaysSince('2026-09-07T12:00:00.000Z', now)).toBe('há 3 dias')
  })
})

describe('formatCnpj', () => {
  it('formata o documento cru que a API envia', () => {
    expect(formatCnpj('11222333000181')).toBe('11.222.333/0001-81')
  })

  it('devolve intacto o que não tem 14 dígitos, em vez de inventar máscara', () => {
    expect(formatCnpj('123')).toBe('123')
  })
})

describe('detailedStatementPath', () => {
  it('filtra o destino pelo parceiro da linha, pelo mês e só pelos consumidos', () => {
    expect(detailedStatementPath(statement())).toBe(
      '/financeiro/detalhado?establishment=est-1&period=2026-08&status=CONSUMED',
    )
  })

  it('sem o parceiro na linha não há endereço — nunca um `establishment=undefined`', () => {
    expect(detailedStatementPath(statement({ establishment: undefined }))).toBeNull()
  })
})
