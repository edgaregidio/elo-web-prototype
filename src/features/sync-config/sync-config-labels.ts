import type { ListDimension } from './sync-config-state'

/** Nomes por dimensão em lista, resolvidos uma vez pela página. */
/** id → nome; `null` = o backend não conhece o id; ausente = ainda não se sabe. */
export type OptionNames = ReadonlyMap<string, string | null>

export type DimensionNames = Record<ListDimension, OptionNames>

/**
 * O rótulo de um id: o nome quando conhecido; "nome indisponível" só quando
 * o backend DISSE que não o conhece; o id cru, sem afirmar nada, enquanto o
 * nome ainda carrega ou a consulta falhou.
 */
export function optionLabel(id: string, names: OptionNames): string {
  const name = names.get(id)
  if (typeof name === 'string') return `${name} (${id})`
  return name === null ? `ID ${id} (nome indisponível)` : `ID ${id}`
}

export const DIMENSION_LABELS: Record<ListDimension | 'giftTypes', string> = {
  tenants: 'Empresas',
  units: 'Unidades',
  partners: 'Parceiros',
  giftTypes: 'Tipos de brinde',
}
