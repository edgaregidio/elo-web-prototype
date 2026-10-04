import type { ListDimension } from './sync-config-state'

/** Nomes por dimensão em lista, resolvidos uma vez pela página. */
export type DimensionNames = Record<ListDimension, ReadonlyMap<string, string>>

/** O rótulo de um id: o nome quando conhecido, o id cru (marcado) quando não. */
export function optionLabel(id: string, names: ReadonlyMap<string, string>): string {
  const name = names.get(id)
  return name ? `${name} (${id})` : `ID ${id} (nome indisponível)`
}

export const DIMENSION_LABELS: Record<ListDimension | 'giftTypes', string> = {
  tenants: 'Empresas',
  units: 'Unidades',
  partners: 'Parceiros',
  giftTypes: 'Tipos de brinde',
}
