import { describe, expect, it } from 'vitest'
import { linkFor } from './link-for'
import type { NotificationItem } from './types/notification.types'

function item(overrides: Partial<NotificationItem>): NotificationItem {
  return {
    id: 'n-1',
    type: 'STATEMENT_APPROVED',
    title: 'Extrato aprovado — 09/2026',
    body: '…',
    data: {},
    relatedEntityType: 'STATEMENT',
    relatedEntityId: 'st-1',
    readAt: null,
    createdAt: '2026-10-14T12:00:00.000Z',
    ...overrides,
  }
}

describe('linkFor (spec PP-24 §3)', () => {
  it.each([
    'STATEMENT_PENDING_ATTACHMENT',
    'STATEMENT_SUBMITTED',
    'STATEMENT_APPROVED',
    'STATEMENT_REJECTED',
    'STATEMENT_PAID',
    'STATEMENT_ATTACHMENT_REMOVED',
    'PAYABLE_PAID',
  ])('%s com establishmentId vai ao financeiro do parceiro, no período', (type) => {
    expect(linkFor(item({ type, data: { establishmentId: 'est-1', period: '2026-09' } }))).toBe(
      '/parceiros/est-1/financeiro?periodo=2026-09',
    )
  })

  it('extrato sem período no payload vai ao financeiro do parceiro sem query', () => {
    expect(linkFor(item({ type: 'STATEMENT_PAID', data: { establishmentId: 'est-1' } }))).toBe(
      '/parceiros/est-1/financeiro',
    )
  })

  it('extrato sem establishmentId cai no fechamento (até PP-104)', () => {
    expect(linkFor(item({ type: 'STATEMENT_SUBMITTED', data: { period: '2026-09' } }))).toBe(
      '/financeiro/fechamento',
    )
  })

  it('exceção decidida vai ao fechamento (PP-108 ainda não mergeado)', () => {
    expect(linkFor(item({ type: 'EXCEPTION_ADJUDICATED', data: { protocolCode: 'X1' } }))).toBe(
      '/financeiro/fechamento',
    )
  })

  it('voucher cancelado abre o voucher pelo id do payload, ou pela entidade relacionada', () => {
    expect(
      linkFor(item({ type: 'VOUCHER_CANCELLED', data: { voucherId: 'v-9', code: 'ABC' } })),
    ).toBe('/vouchers/v-9')
    expect(
      linkFor(
        item({
          type: 'VOUCHER_CANCELLED',
          data: { code: 'ABC' },
          relatedEntityType: 'VOUCHER',
          relatedEntityId: 'v-7',
        }),
      ),
    ).toBe('/vouchers/v-7')
    expect(linkFor(item({ type: 'VOUCHER_CANCELLED', data: {}, relatedEntityId: null }))).toBeNull()
  })

  it('senha redefinida vai à conta', () => {
    expect(linkFor(item({ type: 'PASSWORD_RESET_BY_ADMIN' }))).toBe('/conta')
  })

  it('tipo desconhecido é null: o clique só marca lida', () => {
    expect(linkFor(item({ type: 'SOMETHING_NEW', data: { establishmentId: 'est-1' } }))).toBeNull()
  })

  it('escapa o que entra na URL', () => {
    expect(
      linkFor(
        item({ type: 'STATEMENT_PAID', data: { establishmentId: 'a b', period: '2026 09' } }),
      ),
    ).toBe('/parceiros/a%20b/financeiro?periodo=2026+09')
  })

  describe('sem canReviewStatements (o fechamento mensal é gated por essa flag)', () => {
    const noReview = { canReviewStatements: false }

    it('extrato sem establishmentId e exceção julgada não levam ao fechamento: null', () => {
      expect(linkFor(item({ type: 'STATEMENT_REJECTED', data: {} }), noReview)).toBeNull()
      expect(linkFor(item({ type: 'EXCEPTION_ADJUDICATED' }), noReview)).toBeNull()
    })

    it('com a flag (e por padrão) continuam indo ao fechamento', () => {
      expect(
        linkFor(item({ type: 'STATEMENT_REJECTED', data: {} }), { canReviewStatements: true }),
      ).toBe('/financeiro/fechamento')
      expect(linkFor(item({ type: 'EXCEPTION_ADJUDICATED' }))).toBe('/financeiro/fechamento')
    })

    it('o resto não depende da flag: extrato com establishmentId, voucher e conta', () => {
      expect(
        linkFor(item({ type: 'STATEMENT_PAID', data: { establishmentId: 'est-1' } }), noReview),
      ).toBe('/parceiros/est-1/financeiro')
      expect(linkFor(item({ type: 'PASSWORD_RESET_BY_ADMIN' }), noReview)).toBe('/conta')
    })
  })
})
