import { describe, expect, it } from 'vitest'
import { linkFor } from './link-for'
import {
  canUseRequirement,
  type PermissionRequirement,
  type RemotePermissionDefinition,
} from '../auth/permissions/permission-requirement'
import { requirementForPath } from '../auth/permissions/route-permissions'
import type { PermissionFlag } from '../auth/permissions/permissions.catalog'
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
  ])(
    '%s com establishmentId e período vai à página do extrato (sem restrição de permissão)',
    (type) => {
      expect(linkFor(item({ type, data: { establishmentId: 'est-1', period: '2026-09' } }))).toBe(
        '/financeiro/extratos/est-1/2026-09',
      )
    },
  )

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

  it('exceção decidida sem id no payload cai no fechamento', () => {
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
    expect(linkFor(item({ type: 'PASSWORD_RESET_BY_ADMIN' }))).toBe('/meu-painel/seguranca')
  })

  it('tipo desconhecido é null: o clique só marca lida', () => {
    expect(linkFor(item({ type: 'SOMETHING_NEW', data: { establishmentId: 'est-1' } }))).toBeNull()
  })

  it('escapa o que entra na URL', () => {
    expect(
      linkFor(
        item({ type: 'STATEMENT_PAID', data: { establishmentId: 'a b', period: '2026-09' } }),
      ),
    ).toBe('/financeiro/extratos/a%20b/2026-09')
    // Um período fora de `YYYY-MM` não vira filtro nenhum.
    expect(
      linkFor(item({ type: 'STATEMENT_PAID', data: { establishmentId: 'e', period: 'x' } })),
    ).toBe('/parceiros/e/financeiro')
  })

  describe('só leva a um destino que a pessoa abre (a mesma tabela do router)', () => {
    const only =
      (...flags: PermissionFlag[]) =>
      (requirement: PermissionRequirement): boolean =>
        canUseRequirement(
          requirement,
          { permissions: flags },
          new Map(flags.map((name) => [name, { name } as RemotePermissionDefinition])),
        )

    it('parceiro (canViewPartnerStatementPage, sem PARTNERS_READ): extrato não navega', () => {
      const canReach = only('canViewPartnerStatementPage')
      expect(
        linkFor(item({ type: 'STATEMENT_REJECTED', data: { establishmentId: 'est-1' } }), {
          canReach,
        }),
      ).toBeNull()
    })

    it('central sem a página do parceiro mas com canReviewStatements: o extrato cai no fechamento', () => {
      // `canReviewStatements` abre `/parceiros` também; aqui só o fechamento.
      const canReach = (requirement: PermissionRequirement) =>
        requirement === requirementForPath('/financeiro/fechamento')
      expect(
        linkFor(item({ type: 'STATEMENT_SUBMITTED', data: { establishmentId: 'est-1' } }), {
          canReach,
        }),
      ).toBe('/financeiro/fechamento')
    })

    it('extrato sem establishmentId e exceção julgada: sem canReviewStatements, null', () => {
      const canReach = only('canManageMasterData')
      expect(linkFor(item({ type: 'STATEMENT_REJECTED', data: {} }), { canReach })).toBeNull()
      expect(linkFor(item({ type: 'EXCEPTION_ADJUDICATED' }), { canReach })).toBeNull()
    })

    it('voucher cancelado: só emitir (canIssueVouchers) não abre /vouchers/:id', () => {
      const data = { voucherId: 'v-9' }
      expect(
        linkFor(item({ type: 'VOUCHER_CANCELLED', data }), { canReach: only('canIssueVouchers') }),
      ).toBeNull()
      expect(
        linkFor(item({ type: 'VOUCHER_CANCELLED', data }), {
          canReach: only('canReadQrCodeAndCode'),
        }),
      ).toBe('/vouchers/v-9')
    })

    it('a conta não depende de permissão nenhuma', () => {
      expect(linkFor(item({ type: 'PASSWORD_RESET_BY_ADMIN' }), { canReach: () => false })).toBe(
        '/meu-painel/seguranca',
      )
    })
  })

  describe('review 30/10: extrato com estabelecimento e período abre a página do extrato (PP-428)', () => {
    const reviewer = (requirement: PermissionRequirement) =>
      requirement === 'canReviewStatements' ||
      JSON.stringify(requirement).includes('canReviewStatements')

    it('quem revisa (canReviewStatements) vai a /financeiro/extratos/:id/:period', () => {
      expect(
        linkFor(
          item({
            type: 'STATEMENT_SUBMITTED',
            data: { establishmentId: 'est-1', period: '2026-09' },
          }),
          {
            canReach: reviewer,
          },
        ),
      ).toBe('/financeiro/extratos/est-1/2026-09')
    })

    it('sem a página do extrato, segue o financeiro do parceiro no ano', () => {
      const masterData = (requirement: PermissionRequirement) =>
        JSON.stringify(requirement).includes('canManageMasterData')
      expect(
        linkFor(
          item({
            type: 'STATEMENT_SUBMITTED',
            data: { establishmentId: 'est-1', period: '2026-09' },
          }),
          {
            canReach: masterData,
          },
        ),
      ).toBe('/parceiros/est-1/financeiro?ano=2026')
    })
  })

  describe('review 30/10: exceção julgada abre a própria exceção (PP-108)', () => {
    it('com a permissão de /excecoes vai a /excecoes/:id (pelo exceptionId do payload ou pela entidade)', () => {
      expect(
        linkFor(
          item({
            type: 'EXCEPTION_ADJUDICATED',
            data: { exceptionId: 'ex-1' },
            relatedEntityType: 'EXCEPTION',
            relatedEntityId: 'ex-1',
          }),
        ),
      ).toBe('/excecoes/ex-1')
      expect(
        linkFor(
          item({
            type: 'EXCEPTION_ADJUDICATED',
            data: {},
            relatedEntityType: 'EXCEPTION',
            relatedEntityId: 'ex-2',
          }),
        ),
      ).toBe('/excecoes/ex-2')
    })

    it('sem a permissão de /excecoes cai no fechamento (se o alcança) ou em nada', () => {
      const onlyClosing = (requirement: PermissionRequirement) =>
        requirement === requirementForPath('/financeiro/fechamento')
      expect(
        linkFor(item({ type: 'EXCEPTION_ADJUDICATED', data: { exceptionId: 'ex-1' } }), {
          canReach: onlyClosing,
        }),
      ).toBe('/financeiro/fechamento')
      expect(
        linkFor(item({ type: 'EXCEPTION_ADJUDICATED', data: { exceptionId: 'ex-1' } }), {
          canReach: () => false,
        }),
      ).toBeNull()
    })
  })
})

describe('linkFor · modo parceiro (PP-625)', () => {
  const partner = { partner: true } as const
  const withLinks = (type: string, web: string | null, over: Partial<NotificationItem> = {}) =>
    item({ type, links: { web, app: null }, ...over })

  it.each([
    'STATEMENT_PENDING_ATTACHMENT',
    'STATEMENT_APPROVED',
    'STATEMENT_REJECTED',
    'STATEMENT_PAID',
    'STATEMENT_ATTACHMENT_REMOVED',
    'EXCEPTION_ADJUDICATED',
  ])('%s prefere links.web do item', (type) => {
    expect(
      linkFor(
        withLinks(type, '/parceiro/extratos/st-9', {
          data: { establishmentId: 'est-1', period: '2026-09' },
        }),
        partner,
      ),
    ).toBe('/parceiro/extratos/st-9')
  })

  it('nunca aponta para a GAV, mesmo com establishmentId e período no data e permissão de revisar', () => {
    const href = linkFor(
      item({
        type: 'STATEMENT_APPROVED',
        data: { establishmentId: 'est-1', period: '2026-09' },
        relatedEntityId: 'st-1',
      }),
      { partner: true, canReach: () => true },
    )
    expect(href).toBe('/parceiro/extratos/st-1')
  })

  it('sem links (API antiga), cai em relatedEntityType + relatedEntityId', () => {
    expect(
      linkFor(item({ type: 'STATEMENT_PAID', relatedEntityId: 'st-7' }), partner),
    ).toBe('/parceiro/extratos/st-7')
  })

  it('links.web nulo cai no fallback por entidade', () => {
    expect(linkFor(withLinks('STATEMENT_PAID', null, { relatedEntityId: 'st-7' }), partner)).toBe(
      '/parceiro/extratos/st-7',
    )
  })

  it('exceção sem links: o id relacionado é o da EXCEÇÃO, então vai à lista de extratos', () => {
    expect(
      linkFor(
        item({ type: 'EXCEPTION_ADJUDICATED', relatedEntityType: 'EXCEPTION', relatedEntityId: 'ex-1' }),
        partner,
      ),
    ).toBe('/parceiro/extratos')
  })

  it('sem entidade nenhuma, o último fallback é /parceiro/extratos', () => {
    expect(
      linkFor(item({ type: 'STATEMENT_REJECTED', relatedEntityId: null }), partner),
    ).toBe('/parceiro/extratos')
  })

  it.each([
      'https://evil.example/x',
      '//evil.example/x',
      '/financeiro/fechamento',
      '/parceiro/../excecoes/1',
      '/parceiro/%2e%2e/excecoes/1',
      '/parceiro/%2E%2E/excecoes/1',
      '/parceiro/equipe',
      '/parceiro/extratos/st-1/../../x',
      '/parceiro/extratos/st-1?x=1',
    ])(
    'ignora links.web fora de /parceiro/ (%s)',
    (web) => {
      expect(
        linkFor(withLinks('STATEMENT_PAID', web, { relatedEntityId: 'st-7' }), partner),
      ).toBe('/parceiro/extratos/st-7')
    },
  )

  it('tipos fora de extrato/exceção seguem a regra de sempre também no modo parceiro', () => {
    expect(linkFor(item({ type: 'PASSWORD_RESET_BY_ADMIN' }), partner)).toBe('/meu-painel/seguranca')
  })

  it('no modo central (sem partner), links.web é ignorado e nada muda', () => {
    const base = item({ type: 'STATEMENT_APPROVED', data: {} })
    expect(linkFor({ ...base, links: { web: '/parceiro/extratos/st-9', app: null } })).toBe(
      linkFor(base),
    )
  })
})
