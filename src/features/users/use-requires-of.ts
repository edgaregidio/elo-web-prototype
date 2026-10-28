import { useMemo } from 'react'
import { usePermissionsCatalog } from '../auth/hooks/use-permissions-catalog'
import type { PermissionFlag } from '../auth/permissions/permissions.catalog'

/**
 * Os pré-requisitos (`requires`) de cada flag, como o catálogo da API os
 * declara — a mesma leitura para "Adicionar permissão" e para o pedido de
 * permissão temporária. Flag fora do catálogo não exige nada.
 */
export function useRequiresOf(): (flag: PermissionFlag) => readonly PermissionFlag[] {
  const catalog = usePermissionsCatalog(true)
  return useMemo(() => {
    const byFlag = new Map((catalog.data ?? []).map((item) => [item.name, item.requires ?? []]))
    return (flag: PermissionFlag): readonly PermissionFlag[] => byFlag.get(flag) ?? []
  }, [catalog.data])
}
