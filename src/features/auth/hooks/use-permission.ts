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
import { indexCatalog } from '../permissions/permission-catalog'

const EMPTY_PERMISSIONS: string[] = []
const EMPTY_DEFINITIONS: RemotePermissionDefinition[] = []

export function usePermission() {
  const { user, noActiveMembership } = useAuth()
  const userPermissions = user?.permissions ?? EMPTY_PERMISSIONS
  // Sem vínculo, `GET /permissions` responde 403 NO_ACTIVE_MEMBERSHIP: não
  // adianta pedir, e quem decide a tela é o `noActiveMembership`.
  const {
    data,
    isPending: isPermissionsCatalogLoading,
    isError: isPermissionsCatalogError,
    refetch: refetchPermissionsCatalog,
  } = usePermissionsCatalog(Boolean(user) && !noActiveMembership)
  const definitions = data ?? EMPTY_DEFINITIONS
  const catalog = useMemo(() => indexCatalog(definitions), [definitions])

  const can = useCallback(
    (requirement: PermissionRequirement): boolean => canUseRequirement(requirement, user, catalog),
    [catalog, user],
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
  // Conta central (não vinculada a um estabelecimento) × conta de parceiro.
  // Algumas flags (`canManageUsers`...) são compartilhadas pelos dois lados;
  // um item de menu/rota só da central precisa deste sinal à parte.
  const isCentral = Boolean(user) && !(user?.establishment?.id ?? user?.establishmentId)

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
    void refetchPermissionsCatalog()
  }, [refetchPermissionsCatalog])

  return {
    user,
    isPagana,
    isCentral,
    permissions: userPermissions,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
    hasCapability,
    can,
    canViewMonetaryTotals,
    isPermissionsCatalogLoading,
    // Um refetch em segundo plano que falhe mantém o catálogo em cache: só é
    // fatal quando não há catálogo nenhum.
    hasPermissionsCatalogError: isPermissionsCatalogError && !data,
    retryPermissionsCatalog,
  }
}
