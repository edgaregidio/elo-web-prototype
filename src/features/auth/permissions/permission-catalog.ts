/**
 * O catálogo de permissões como a API o serve (`GET /permissions` e
 * `GET /permissions/categories`, ADR-0034, PP-472/PP-473) e as regras PURAS
 * que as telas usam para apresentá-lo: o que se oferece para conceder, em que
 * grupo cada permissão aparece e quais pré-requisitos vão junto.
 *
 * A API é dona do vocabulário. Desde o PP-472 ela devolve duas gerações:
 *
 * - as chaves v2 `modelo.ação` (`voucher.view`), primeiro, com `category` e
 *   `deprecated: false`, sem `scope`;
 * - as flags legadas `canXxx`, depois, com `category: null`, `deprecated: true`,
 *   `scope` e `replacedBy` (as v2 que as substituem).
 *
 * Só as legadas são concedíveis até o PP-474 (a API recusa uma v2 com 400).
 * Por isso a web oferece as legadas e as agrupa pela categoria da v2 que as
 * substitui (decisão DW1 do PP-473). Um nome que esta build não conhece nunca
 * é descartado: ele cai no grupo "Outras".
 */

import { LEGACY_PERMISSION_LABELS } from './legacy-permission-labels'

/** Um nome de permissão vindo da API — conhecido por esta build ou não. */
export type PermissionName = string

export type PermissionChannel = 'web' | 'app' | 'both'

/** Uma entrada de `GET /permissions`. Campos novos são opcionais: a API antiga não os manda. */
export interface RemotePermissionDefinition {
  name: PermissionName
  /** Categoria da chave v2; `null` (ou ausente, API antiga) numa legada. */
  category?: string | null
  /** Só nas legadas (ADR-0034 D1). Nunca esconde nada na web (PP-473 AC4). */
  scope?: 'gav' | 'partner'
  channel: PermissionChannel
  exposesMonetaryTotals: boolean
  exposesPersonalData?: boolean
  /** pt-BR nas v2 (é o rótulo do Anexo B); inglês nas legadas. */
  description: string
  /** PP-170: os pré-requisitos DIRETOS, sempre da mesma geração. */
  requires?: PermissionName[]
  /** `true` nas legadas, `false` nas v2; ausente na API anterior ao PP-472. */
  deprecated?: boolean
  /** Numa legada, as v2 que a substituem (a principal primeiro). */
  replacedBy?: PermissionName[]
}

/** Uma entrada de `GET /permissions/categories`, na ordem de apresentação. */
export interface PermissionCategory {
  key: string
  label: string
  description: string
}

/** Chave do grupo das permissões sem categoria conhecida. Sempre o último. */
export const OTHER_GROUP_KEY = '__other'
export const OTHER_GROUP_LABEL = 'Outras'
/** Chave do grupo único usado quando as categorias não carregaram. */
export const UNGROUPED_KEY = '__all'

export interface PermissionGroup {
  key: string
  /** `null` no grupo único sem categorias: a tela não desenha cabeçalho. */
  label: string | null
  description?: string
  names: PermissionName[]
}

/**
 * Pode ser oferecida para concessão hoje? Só as legadas (PP-474 ainda não
 * aceita as v2). A API anterior ao PP-472 não manda `deprecated`: tudo o que
 * ela lista é legado, então ausente conta como concedível.
 * TODO(PP-474/PP-476): quando a API aceitar as v2, este predicado muda.
 */
export function isGrantable(definition: RemotePermissionDefinition): boolean {
  return definition.deprecated !== false
}

export type CatalogIndex = ReadonlyMap<PermissionName, RemotePermissionDefinition>

// Um índice por resposta do catálogo (o array do cache do react-query é
// estável): guardas de rota, apresentação e cada linha reaproveitam o mesmo Map.
const indexes = new WeakMap<readonly RemotePermissionDefinition[], CatalogIndex>()
const EMPTY_INDEX: CatalogIndex = new Map()

export function indexCatalog(
  catalog: readonly RemotePermissionDefinition[] | undefined,
): CatalogIndex {
  if (!catalog) return EMPTY_INDEX
  let index = indexes.get(catalog)
  if (!index) {
    index = new Map(catalog.map((definition) => [definition.name, definition]))
    indexes.set(catalog, index)
  }
  return index
}

/**
 * A categoria em que a permissão aparece: a própria (v2) ou, numa legada, a
 * da PRIMEIRA chave do `replacedBy` (o Anexo C do ADR-0034 põe a principal
 * primeiro: `canValidateVouchers` → `validation`). Sem nada disso, `undefined`
 * (vai para "Outras").
 */
export function resolveCategory(name: PermissionName, catalog: CatalogIndex): string | undefined {
  const definition = catalog.get(name)
  if (!definition) return undefined
  if (definition.category) return definition.category
  const primary = definition.replacedBy?.[0]
  if (!primary) return undefined
  // A categoria de uma v2 é sempre o prefixo dela (ADR-0034, Anexo A).
  return catalog.get(primary)?.category ?? primary.split('.')[0]
}

/**
 * Agrupa `names` pelas categorias da API, na ordem dela, cada grupo na ordem
 * em que os nomes chegaram; o que não tem categoria conhecida vai para
 * "Outras", no fim. Sem categorias (ainda carregando ou a rota falhou), tudo
 * fica num grupo único sem cabeçalho: a tela continua usável (PP-473 AC3).
 * Grupos vazios não aparecem.
 */
export function groupPermissions(
  names: readonly PermissionName[],
  catalog: CatalogIndex,
  categories: readonly PermissionCategory[] | undefined,
): PermissionGroup[] {
  if (names.length === 0) return []
  // Sem categorias, ou sem o catálogo para saber a de cada nome (ainda
  // carregando, ou falhou): tudo cairia em "Outras", o que diria errado.
  if (!categories || categories.length === 0 || catalog.size === 0) {
    return [{ key: UNGROUPED_KEY, label: null, names: [...names] }]
  }
  const byCategory = new Map<string, PermissionName[]>()
  const other: PermissionName[] = []
  const known = new Set(categories.map((category) => category.key))
  for (const name of names) {
    const category = resolveCategory(name, catalog)
    if (category !== undefined && known.has(category)) {
      const bucket = byCategory.get(category) ?? []
      bucket.push(name)
      byCategory.set(category, bucket)
    } else {
      other.push(name)
    }
  }
  const groups: PermissionGroup[] = categories
    .filter((category) => byCategory.has(category.key))
    .map((category) => ({
      key: category.key,
      label: category.label,
      description: category.description,
      names: byCategory.get(category.key)!,
    }))
  if (other.length > 0)
    groups.push({ key: OTHER_GROUP_KEY, label: OTHER_GROUP_LABEL, names: other })
  return groups
}

/**
 * Os pré-requisitos que faltam para `selected` valer, FECHADOS sob
 * transitividade: a API só declara os diretos (`requires`), e uma cadeia v2
 * chega a três (`voucher.issueCorporate` → `voucher.issue` → `voucher.view`).
 * Repete até nada novo entrar. Devolve `exigida -> quem a exigiu primeiro`;
 * o que já é tido (`held`) ou já está escolhido não entra.
 */
export function missingPrerequisites<T extends PermissionName>(
  selected: readonly T[],
  held: ReadonlySet<T>,
  requiresOf: (name: T) => readonly T[],
): Map<T, T> {
  const missing = new Map<T, T>()
  const chosen = new Set(selected)
  const queue: T[] = [...selected]
  while (queue.length > 0) {
    const name = queue.shift()!
    for (const required of requiresOf(name)) {
      if (held.has(required) || chosen.has(required) || missing.has(required)) continue
      missing.set(required, name)
      queue.push(required)
    }
  }
  return missing
}

/** Por que uma permissão não pode ser marcada: o fecho sai do concedível. */
export const UNAVAILABLE_PREREQUISITE_REASON =
  'Exige uma permissão que não pode ser concedida aqui.'

/**
 * Marcar `name` traria junto (pelo fecho dos pré-requisitos que faltam) um
 * nome fora de `grantable` — uma v2 antes do PP-474, ou um nome fora do
 * catálogo —, e a API recusaria o pedido inteiro.
 */
export function needsUnavailablePrerequisite<T extends PermissionName>(
  name: T,
  held: ReadonlySet<T>,
  requiresOf: (name: T) => readonly T[],
  grantable: ReadonlySet<PermissionName>,
): boolean {
  return [...missingPrerequisites([name], held, requiresOf).keys()].some(
    (required) => !grantable.has(required),
  )
}

/**
 * O inverso de `missingPrerequisites`: as de `selected` que deixam de valer
 * quando `removed` sai — as que exigem alguma delas, em qualquer nível.
 */
export function dependentsOf<T extends PermissionName>(
  removed: readonly T[],
  selected: readonly T[],
  requiresOf: (name: T) => readonly T[],
): Set<T> {
  const gone = new Set<T>(removed)
  const dependents = new Set<T>()
  let grew = true
  while (grew) {
    grew = false
    for (const item of selected) {
      if (gone.has(item)) continue
      if (requiresOf(item).some((required) => gone.has(required))) {
        gone.add(item)
        dependents.add(item)
        grew = true
      }
    }
  }
  return dependents
}

/**
 * O rótulo de uma permissão, numa ordem só: rótulo pt-BR da legada → numa v2
 * (`deprecated: false`), o `description` da API, que é o rótulo pt-BR do
 * Anexo B → numa legada (ou sem `deprecated`, API antiga) sem rótulo local, o rótulo da v2
 * principal que a substitui (o `description` da legada é inglês e não vai
 * para a tela) → o próprio nome. Nunca some: no pior caso aparece o código.
 */
export function permissionLabel(name: PermissionName, catalog?: CatalogIndex): string {
  return namedPermissionLabel(name, catalog) ?? name
}

/** O rótulo, ou `undefined` quando nada nomeia a permissão (só sobraria o código). */
export function namedPermissionLabel(
  name: PermissionName,
  catalog?: CatalogIndex,
): string | undefined {
  // `hasOwn`: um nome como `constructor` não pode cair no protótipo do objeto.
  const legacy = Object.hasOwn(LEGACY_PERMISSION_LABELS, name)
    ? LEGACY_PERMISSION_LABELS[name]
    : undefined
  if (legacy) return legacy
  const definition = catalog?.get(name)
  if (!definition) return undefined
  // Só a v2 (`deprecated: false`) tem `description` pt-BR; ausente (API
  // anterior ao PP-472) é legada, e o texto dela é inglês.
  if (definition.deprecated === false) return definition.description || undefined
  const primary = definition.replacedBy?.[0]
  return (primary && catalog?.get(primary)?.description) || undefined
}

/**
 * O que a permissão é, em pt-BR: numa legada, as v2 que ela inclui
 * (`replacedBy`), com os rótulos que a API serve. Sem isso, nada: o
 * `description` de uma legada é inglês e não vai para a tela, e o de uma v2
 * (ou desconhecida) já é o rótulo.
 */
export function permissionIncludes(
  name: PermissionName,
  catalog: CatalogIndex,
): string | undefined {
  const definition = catalog.get(name)
  if (!definition) return undefined
  // Sem rótulo local, o título é o da v2 principal (se ela tiver): não repete.
  const title = Object.hasOwn(LEGACY_PERMISSION_LABELS, name)
    ? undefined
    : namedPermissionLabel(name, catalog)
  const replacedBy = definition.replacedBy ?? []
  const listed = replacedBy
    .filter((_key, index) => !(index === 0 && title !== undefined))
    .map((key) => catalog.get(key)?.description)
    .filter((label): label is string => Boolean(label))
  return listed.length > 0 ? `Inclui: ${listed.join('; ')}.` : undefined
}

/**
 * O canal de uma permissão: catálogo da API → canal da própria concessão →
 * nada. Informativo só (ADR-0034 D6): nunca restringe.
 */
export function permissionChannel(
  name: PermissionName,
  catalog: CatalogIndex,
  grantChannel?: PermissionChannel,
): PermissionChannel | undefined {
  return catalog.get(name)?.channel ?? grantChannel
}
