import type { PermissionFlag } from '../auth/permissions/permissions.catalog'

/**
 * O que muda ao trocar o perfil de `from` para `to` (PP-367): `added` são as
 * permissões que o usuário passa a ter, `removed` as que deixa de ter. Ordem
 * estável (a de cada lista de origem) e sem repetição.
 */
export function diffProfilePermissions(
  from: readonly PermissionFlag[],
  to: readonly PermissionFlag[],
): { added: PermissionFlag[]; removed: PermissionFlag[] } {
  const before = new Set(from)
  const after = new Set(to)
  return {
    added: [...after].filter((flag) => !before.has(flag)),
    removed: [...before].filter((flag) => !after.has(flag)),
  }
}
