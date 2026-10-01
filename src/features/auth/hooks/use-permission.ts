import { useCallback, useMemo } from 'react'
import { useAuth } from '../context/use-auth'
import type { PermissionFlag } from '../permissions/permissions.catalog'
import type { CapabilityName } from '../types/auth.types'
import {
  canUseRequirement,
  type PermissionRequirement,
  type RemotePermissionDefinition,
} from '../permissions/permission-requirement'
import { usePermissionsCatalog } from './use-permissions-catalog'

const EMPTY_PERMISSIONS: string[] = []
const EMPTY_DEFINITIONS: RemotePermissionDefinition[] = []
const EMPTY_CATALOG: ReadonlyMap<PermissionFlag, RemotePermissionDefinition> = new Map()

export function usePermission() {
  const { user, noActiveMembership } = useAuth()
  const userPermissions = user?.permissions ?? EMPTY_PERMISSIONS
  // Sem vínculo, `GET /permissions` responde 403 NO_ACTIVE_MEMBERSHIP: não
  // adianta pedir, e quem decide a tela é o `noActiveMembership`.
  const {
    data,
    isPending,
    isError,
    refetch,
  } = usePermissionsCatalog(Boolean(user) && !noActiveMembership)
  const definitions = data?.definitions ?? EMPTY_DEFINITIONS
  const catalog = data?.byName ?? EMPTY_CATALOG

  const can = useCallback(
    (requirement: PermissionRequirement): boolean => canUseRequirement(requirement, user, catalog),
    [user, catalog],
  )

  const hasPermission = useCallback((flag: PermissionFlag): boolean => can(flag), [can])

  const hasAnyPermission = useCallback(
    (flags: PermissionFlag[]): boolean => can({ any: flags }),
    [can],
  )

  const hasAllPermissions = useCallback(
    (flags: PermissionFlag[]): boolean => can({ all: flags }),
    [can],
  )

  const isPagana = Boolean(user?.pagana)

  // Sem o bloco `capabilities` (entre o restore do JWT e a resposta do
  // /auth/me), a resposta é FALSE: assumir true mostraria botões que a API
  // recusa com 409.
  const hasCapability = useCallback(
    (name: CapabilityName): boolean => user?.capabilities?.[name] ?? false,
    [user],
  )

  const canViewMonetaryTotals = useMemo(
    () =>
      definitions.some(
        (definition) =>
          definition.exposesMonetaryTotals && userPermissions.includes(definition.name),
      ),
    [definitions, userPermissions],
  )

  const retryPermissionsCatalog = useCallback(() => {
    void refetch()
  }, [refetch])

  return {
    user,
    isPagana,
    permissions: userPermissions,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
    hasCapability,
    can,
    canViewMonetaryTotals,
    isPermissionsCatalogLoading: isPending,
    // Um refetch em segundo plano que falhe mantém o catálogo em cache: só é
    // fatal quando não há catálogo nenhum.
    hasPermissionsCatalogError: isError && !data,
    retryPermissionsCatalog,
  }
}
