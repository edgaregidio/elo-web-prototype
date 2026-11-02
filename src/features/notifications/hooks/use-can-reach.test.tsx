import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useCanReach } from './use-can-reach'

const permission = { can: vi.fn(() => false), isPermissionsCatalogLoading: false }
const auth = { noActiveMembership: false }
vi.mock('../../auth/hooks/use-permission', () => ({ usePermission: () => permission }))
vi.mock('../../auth/context/use-auth', () => ({ useAuth: () => auth }))

describe('useCanReach', () => {
  it('decide pelo requisito da rota quando o catálogo de permissões já carregou', () => {
    permission.isPermissionsCatalogLoading = false
    const { result } = renderHook(() => useCanReach())
    expect(result.current('canReviewStatements')).toBe(false)
  })

  it('com o catálogo ainda carregando, não descarta o destino: a guarda da rota decide quando ele chegar', () => {
    permission.isPermissionsCatalogLoading = true
    const { result } = renderHook(() => useCanReach())
    expect(result.current('canReviewStatements')).toBe(true)
  })

  it('sem vínculo ativo nada é alcançável, carregando ou não', () => {
    permission.isPermissionsCatalogLoading = true
    auth.noActiveMembership = true
    const { result } = renderHook(() => useCanReach())
    expect(result.current('canReviewStatements')).toBe(false)
    auth.noActiveMembership = false
  })
})
