import { useMemo } from 'react'
import { usePermissionsCatalog } from '../auth/hooks/use-permissions-catalog'
import { indexCatalog, type PermissionName } from '../auth/permissions/permission-catalog'

const NONE: readonly PermissionName[] = []

/**
 * Os pré-requisitos DIRETOS (`requires`) de cada permissão, como o catálogo
 * da API os declara — a mesma leitura para o editor de perfil, "Adicionar
 * permissão" e o pedido de permissão temporária, sobre o mesmo índice
 * (`indexCatalog`, um por resposta). O fecho transitivo é do
 * `missingPrerequisites`. Permissão fora do catálogo não exige nada.
 */
export function useRequiresOf(): (name: PermissionName) => readonly PermissionName[] {
  const data = usePermissionsCatalog(true).data
  return useMemo(() => {
    const catalog = indexCatalog(data)
    return (name: PermissionName): readonly PermissionName[] => catalog.get(name)?.requires ?? NONE
  }, [data])
}
