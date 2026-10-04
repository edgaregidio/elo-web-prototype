import type { ListDimension } from './sync-config-state'

/** O rótulo de um id: o nome quando conhecido, o id cru (marcado) quando não. */
export function optionLabel(id: string, names: ReadonlyMap<string, string>): string {
  const name = names.get(id)
  return name ? `${name} (${id})` : `ID ${id} (nome indisponível)`
}

/** Junta os nomes conhecidos: os da consulta e os que o operador acabou de escolher. */
export function mergeNames(
  ...sources: ReadonlyArray<ReadonlyMap<string, string>>
): Map<string, string> {
  const merged = new Map<string, string>()
  for (const source of sources) for (const [id, name] of source) merged.set(id, name)
  return merged
}

export const DIMENSION_LABELS: Record<ListDimension | 'giftTypes', string> = {
  tenants: 'Empresas',
  units: 'Unidades',
  partners: 'Parceiros',
  giftTypes: 'Tipos de brinde',
}
