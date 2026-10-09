import { describe, expect, it } from 'vitest'
import { canUseRequirement, type RemotePermissionDefinition } from './permission-requirement'
import type { PermissionFlag } from './permissions.catalog'
import { getFirstAllowedRoute, requirementForPath } from './route-permissions'

const catalog = new Map<PermissionFlag, RemotePermissionDefinition>(
  (
    [
      'canManageMasterData',
      'canReviewStatements',
      'canViewPartnerStatementPage',
      'canViewMonthlyHistory',
    ] as const
  ).map((name) => [
    name,
    { name, scope: 'gav', channel: 'web', exposesMonetaryTotals: false, description: '' },
  ]),
)

const canWith = (...permissions: string[]) => {
  const user = { permissions }
  return (requirement: Parameters<typeof canUseRequirement>[0]) =>
    canUseRequirement(requirement, user, catalog)
}

describe('route permissions', () => {
  // A API aceita `canManageMasterData` OU `canReviewStatements` nas leituras de
  // `/establishments`, de onde a tela de parceiros lê. A mesa de extratos
  // trabalha a partir da página do parceiro, então a rota é dela também.
  it('opens /parceiros to the master-data desk and to the statement desk', () => {
    const requirement = requirementForPath('/parceiros')!
    expect(canWith('canManageMasterData')(requirement)).toBe(true)
    expect(canWith('canReviewStatements')(requirement)).toBe(true)
  })

  // Flag de parceiro: a API de estabelecimentos não a aceita, e a rota
  // levaria a um 403.
  it('keeps /parceiros closed to a holder of canViewPartnerStatementPage alone', () => {
    expect(canWith('canViewPartnerStatementPage')(requirementForPath('/parceiros')!)).toBe(false)
  })

  it('lands a statement reviewer on /parceiros when nothing earlier in the order is open', () => {
    expect(getFirstAllowedRoute(canWith('canReviewStatements'))).toBe('/parceiros')
  })
})
