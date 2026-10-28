import { useMemo } from 'react'
import { usePermissionsCatalog } from '../auth/hooks/use-permissions-catalog'
import type { PermissionName } from '../auth/permissions/permission-catalog'

/**
 * Os pré-requisitos DIRETOS (`requires`) de cada permissão, como o catálogo
 * da API os declara — a mesma leitura para o editor de perfil, "Adicionar
 * permissão" e o pedido de permissão temporária. O fecho transitivo é do
 * `missingPrerequisites`. Permissão fora do catálogo não exige nada.
 */
export function useRequiresOf(): (name: PermissionName) => readonly PermissionName[] {
  const catalog = usePermissionsCatalog(true)
  return useMemo(() => {
    const byName = new Map((catalog.data ?? []).map((item) => [item.name, item.requires ?? []]))
    return (name: PermissionName): readonly PermissionName[] => byName.get(name) ?? []
  }, [catalog.data])
}
