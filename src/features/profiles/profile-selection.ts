import {
  dependentsOf,
  missingPrerequisites,
  type PermissionName,
} from '../auth/permissions/permission-catalog'

/**
 * A seleção de permissões do editor de perfil (PP-473 AC2): o conjunto
 * marcado e, dentro dele, os pré-requisitos que o editor marcou sozinho.
 * Funções puras — o componente guarda o resultado num estado só.
 */
export interface ProfileSelection {
  permissions: PermissionName[]
  /** Marcados pelo editor como pré-requisito, não pelo operador. */
  autoAdded: ReadonlySet<PermissionName>
}

type RequiresOf = (name: PermissionName) => readonly PermissionName[]

/** Marca `flag` e o fecho dos pré-requisitos que faltam (estes, como automáticos). */
export function selectPermission(
  selection: ProfileSelection,
  flag: PermissionName,
  requiresOf: RequiresOf,
): ProfileSelection {
  if (selection.permissions.includes(flag)) return selection
  const missing = [
    ...missingPrerequisites([flag], new Set(selection.permissions), requiresOf).keys(),
  ]
  const autoAdded = new Set(selection.autoAdded)
  autoAdded.delete(flag)
  for (const item of missing) autoAdded.add(item)
  return { permissions: [...selection.permissions, flag, ...missing], autoAdded }
}

/**
 * Tira `names` e, junto, as marcadas que dependem delas (em qualquer nível:
 * sem isso o salvar levaria a dependente sem o pré-requisito, 409) e os
 * automáticos que nada mais exige. `cascaded` são as dependentes que saíram
 * sem o operador pedir — a tela avisa.
 */
export function removePermissions(
  selection: ProfileSelection,
  names: readonly PermissionName[],
  requiresOf: RequiresOf,
): { selection: ProfileSelection; cascaded: PermissionName[] } {
  const present = names.filter((name) => selection.permissions.includes(name))
  if (present.length === 0) return { selection, cascaded: [] }
  const cascaded = [...dependentsOf(present, selection.permissions, requiresOf)]
  const gone = new Set([...present, ...cascaded])
  let next = selection.permissions.filter((item) => !gone.has(item))
  let pruned = true
  while (pruned) {
    pruned = false
    const needed = new Set(next.flatMap((item) => [...requiresOf(item)]))
    const orphan = next.filter((item) => selection.autoAdded.has(item) && !needed.has(item))
    if (orphan.length > 0) {
      next = next.filter((item) => !orphan.includes(item))
      pruned = true
    }
  }
  const autoAdded = new Set([...selection.autoAdded].filter((item) => next.includes(item)))
  return { selection: { permissions: next, autoAdded }, cascaded }
}
