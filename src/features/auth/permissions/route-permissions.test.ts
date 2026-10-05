import { describe, expect, it } from 'vitest'
import { getFirstAllowedRoute, requirementForPath } from './route-permissions'

describe('route permissions', () => {
  // A API exige `canManageMasterData` em toda rota de `/establishments`, de
  // onde a tela de parceiros lê: abrir a rota a outra flag leva a um 403.
  it('opens /partners only to canManageMasterData', () => {
    expect(requirementForPath('/partners')).toBe('canManageMasterData')
  })

  it('does not land a statement reviewer on /partners', () => {
    const reviewer = new Set(['canReviewStatements', 'canViewPartnerStatementPage'])
    const route = getFirstAllowedRoute(
      (requirement) => typeof requirement === 'string' && reviewer.has(requirement),
    )
    expect(route).not.toBe('/partners')
  })
})
