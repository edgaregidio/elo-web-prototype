import { describe, expect, it } from 'vitest'
import { canUseRequirement, type RemotePermissionDefinition } from './permission-requirement'
import type { PermissionFlag } from './permissions.catalog'
import { getFirstAllowedRoute, requirementForPath } from './route-permissions'
import { getFirstAllowedRoute as getFirstAllowedRouteByFlags } from './first-allowed-route'

const catalog = new Map<PermissionFlag, RemotePermissionDefinition>(
  (
    [
      'canManageMasterData',
      'canReviewStatements',
      'canViewPartnerStatementPage',
      'canViewMonthlyHistory',
      'canManageGlobalSyncConfig',
      'canConfigureCompanySync',
      'canViewCompanyStructure',
    ] as const
  ).map((name) => [
    name,
    { name, scope: 'gav', channel: 'web', exposesMonetaryTotals: false, description: '' },
  ]),
)

const canWith = (...permissions: string[]) => canAs(false, ...permissions)

const canAs = (pagana: boolean, ...permissions: string[]) => {
  const user = { permissions, pagana }
  return (requirement: Parameters<typeof canUseRequirement>[0]) =>
    canUseRequirement(requirement, user, catalog)
}

describe('route permissions', () => {
  // A API aceita `canManageMasterData` OU `canReviewStatements` nas leituras de
  // `/establishments`, de onde a tela de parceiros lê. A mesa de extratos
  // trabalha a partir da página do parceiro, então a rota é dela também.
  it('opens /partners to the master-data desk and to the statement desk', () => {
    const requirement = requirementForPath('/partners')!
    expect(canWith('canManageMasterData')(requirement)).toBe(true)
    expect(canWith('canReviewStatements')(requirement)).toBe(true)
  })

  // Flag de parceiro: a API de estabelecimentos não a aceita, e a rota
  // levaria a um 403.
  it('keeps /partners closed to a holder of canViewPartnerStatementPage alone', () => {
    expect(canWith('canViewPartnerStatementPage')(requirementForPath('/partners')!)).toBe(false)
  })

  it('lands a statement reviewer on /partners when nothing earlier in the order is open', () => {
    expect(getFirstAllowedRoute(canWith('canReviewStatements'))).toBe('/partners')
  })

  // PP-345: um item de menu só para as duas metades da sincronização.
  describe('/sync-config (OR das duas permissões)', () => {
    const requirement = requirementForPath('/sync-config')!

    it('abre para o superadmin com a flag do recorte global', () => {
      expect(canAs(true, 'canManageGlobalSyncConfig')(requirement)).toBe(true)
    })

    it('abre para quem configura a política e lê a estrutura', () => {
      expect(canAs(false, 'canConfigureCompanySync', 'canViewCompanyStructure')(requirement)).toBe(
        true,
      )
    })

    it('a política sem a leitura da estrutura não teria o que listar', () => {
      expect(canAs(false, 'canConfigureCompanySync')(requirement)).toBe(false)
    })

    it('quem só tem a política chega em /sync-config pelo login (adaptador de flags)', () => {
      expect(
        getFirstAllowedRouteByFlags(
          (flag) => flag === 'canConfigureCompanySync' || flag === 'canViewCompanyStructure',
        ),
      ).toBe('/sync-config')
    })

    it('fica fechada para a flag do recorte SEM ser superadmin (a API daria 403)', () => {
      expect(canAs(false, 'canManageGlobalSyncConfig')(requirement)).toBe(false)
    })

    it('fica fechada para quem só lê a estrutura', () => {
      expect(canAs(false, 'canViewCompanyStructure')(requirement)).toBe(false)
      expect(canAs(true)(requirement)).toBe(false)
    })
  })
})
