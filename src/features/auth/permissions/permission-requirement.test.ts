import { describe, expect, it } from 'vitest'
import { canUseRequirement, type RemotePermissionDefinition } from './permission-requirement'

const catalog = new Map<RemotePermissionDefinition['name'], RemotePermissionDefinition>([
  [
    'canIssueVouchers',
    {
      name: 'canIssueVouchers',
      scope: 'gav',
      channel: 'web',
      exposesMonetaryTotals: false,
      description: '',
    },
  ],
  [
    'canAttachFilesToGav',
    {
      name: 'canAttachFilesToGav',
      scope: 'gav',
      channel: 'app',
      exposesMonetaryTotals: false,
      description: '',
    },
  ],
  [
    'canReviewStatements',
    {
      name: 'canReviewStatements',
      scope: 'partner',
      channel: 'web',
      exposesMonetaryTotals: true,
      description: '',
    },
  ],
])

describe('canUseRequirement', () => {
  const user = {
    permissions: ['canIssueVouchers', 'canAttachFilesToGav', 'canReviewStatements'],
    pagana: false,
  }

  it('fails closed for a permission missing from the remote catalogue', () => {
    const incompleteCatalog = new Map(catalog)
    incompleteCatalog.delete('canAttachFilesToGav')

    expect(canUseRequirement('canAttachFilesToGav', user, incompleteCatalog)).toBe(false)
  })

  it('supports single, any and all requirements', () => {
    expect(canUseRequirement('canIssueVouchers', user, catalog)).toBe(true)
    expect(
      canUseRequirement({ any: ['canAttachFilesToGav', 'canReviewStatements'] }, user, catalog),
    ).toBe(true)
    expect(
      canUseRequirement({ all: ['canIssueVouchers', 'canReviewStatements'] }, user, catalog),
    ).toBe(true)
  })

  describe('anyOf / allOf (PP-345)', () => {
    const rule = {
      anyOf: [
        { allOf: [{ pagana: true as const }, 'canIssueVouchers' as const] },
        'canReviewStatements' as const,
      ],
    }

    it('aceita qualquer um dos ramos, e cada ramo allOf exige todos', () => {
      expect(canUseRequirement(rule, { permissions: ['canReviewStatements'] }, catalog)).toBe(true)
      expect(
        canUseRequirement(rule, { permissions: ['canIssueVouchers'], pagana: true }, catalog),
      ).toBe(true)
      expect(canUseRequirement(rule, { permissions: ['canIssueVouchers'] }, catalog)).toBe(false)
      expect(canUseRequirement(rule, { permissions: [], pagana: true }, catalog)).toBe(false)
    })

    it('allOf vazio não libera nada; anyOf vazio também não', () => {
      expect(canUseRequirement({ allOf: [] }, user, catalog)).toBe(false)
      expect(canUseRequirement({ anyOf: [] }, user, catalog)).toBe(false)
    })
  })

  it('{ exposesMonetaryTotals: true } passa se o usuário tem alguma flag do catálogo com esse atributo', () => {
    expect(
      canUseRequirement(
        { exposesMonetaryTotals: true },
        { permissions: ['canReviewStatements'], pagana: false },
        catalog,
      ),
    ).toBe(true)
  })

  it('{ exposesMonetaryTotals: true } falha se nenhuma flag do usuário tem esse atributo', () => {
    expect(
      canUseRequirement(
        { exposesMonetaryTotals: true },
        { permissions: ['canIssueVouchers', 'canAttachFilesToGav'], pagana: false },
        catalog,
      ),
    ).toBe(false)
  })

  it('{ exposesMonetaryTotals: true } falha sem usuário', () => {
    expect(canUseRequirement({ exposesMonetaryTotals: true }, null, catalog)).toBe(false)
  })
})
