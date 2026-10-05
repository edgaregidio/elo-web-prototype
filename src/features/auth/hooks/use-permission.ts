import { useCallback, useMemo } from 'react'
import { useAuth } from '../context/use-auth'
import type { PermissionFlag } from '../permissions/permissions.catalog'
import type { CapabilityName } from '../types/auth.types'
import {
  canUseRequirement,
  type PermissionRequirement,
} from '../permissions/permission-requirement'
import { usePermissionsCatalog } from './use-permissions-catalog'

const EMPTY_PERMISSIONS: string[] = []
const EMPTY_DEFINITIONS: never[] = []

export function usePermission() {
  const { user } = useAuth()
  const userPermissions = user?.permissions ?? EMPTY_PERMISSIONS
  const {
    data,
    isPending: isPermissionsCatalogLoading,
    isError: isPermissionsCatalogError,
    isFetching: isPermissionsCatalogFetching,
    refetch: refetchPermissionsCatalog,
  } = usePermissionsCatalog(Boolean(user))
  const definitions = data ?? EMPTY_DEFINITIONS
  const catalog = useMemo(
    () => new Map(definitions.map((definition) => [definition.name, definition])),
    [definitions],
  )

  const hasPermission = useCallback(
    (flag: PermissionFlag): boolean => canUseRequirement(flag, user, catalog),
    [catalog, user],
  )

  const hasAnyPermission = useCallback(
    (flags: PermissionFlag[]): boolean => canUseRequirement({ any: flags }, user, catalog),
    [catalog, user],
  )

  const hasAllPermissions = useCallback(
    (flags: PermissionFlag[]): boolean => canUseRequirement({ all: flags }, user, catalog),
    [catalog, user],
  )

  const isPagana = Boolean(user?.pagana)

  // Sem o bloco `capabilities` (entre o restore do JWT e a resposta do
  // /auth/me), a resposta é FALSE: assumir true mostraria botões que a API
  // recusa com 409.
  const hasCapability = useCallback(
    (name: CapabilityName): boolean => user?.capabilities?.[name] ?? false,
    [user],
  )

  const can = useCallback(
    (requirement: PermissionRequirement): boolean => canUseRequirement(requirement, user, catalog),
    [catalog, user],
  )

  const canViewMonetaryTotals = useMemo(
    () =>
      definitions.some(
        (definition) =>
          definition.exposesMonetaryTotals && userPermissions.includes(definition.name),
      ),
    [definitions, userPermissions],
  )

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
    isPermissionsCatalogLoading,
    hasPermissionsCatalogError: isPermissionsCatalogError && !data,
    isPermissionsCatalogFetching,
    retryPermissionsCatalog: refetchPermissionsCatalog,
  }
}
