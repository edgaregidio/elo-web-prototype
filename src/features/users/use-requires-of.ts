import { useMemo } from 'react'
import { usePermissionPresentation } from '../auth/hooks/use-permission-presentation'
import type { PermissionName } from '../auth/permissions/permission-catalog'

/**
 * Os pré-requisitos DIRETOS (`requires`) de cada permissão, como o catálogo
 * da API os declara — a mesma leitura para o editor de perfil, "Adicionar
 * permissão" e o pedido de permissão temporária, sobre o mesmo índice da
 * apresentação. O fecho transitivo é do `missingPrerequisites`. Permissão
 * fora do catálogo não exige nada.
 */
const NONE: readonly PermissionName[] = []

export function useRequiresOf(): (name: PermissionName) => readonly PermissionName[] {
  const { catalog } = usePermissionPresentation()
  return useMemo(
    () =>
      (name: PermissionName): readonly PermissionName[] =>
        catalog.get(name)?.requires ?? NONE,
    [catalog],
  )
}
