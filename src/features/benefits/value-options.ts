import { formatCentsBRL } from '../../lib/format'
import type { Benefit } from './types/benefit.types'

/** A lista de valores (spec 2026-10-01 §7.1). Resposta antiga (só `valueTierCents`) vira lista de um — por um release. */
export function valueOptionsOf(
  b: Partial<Pick<Benefit, 'valueOptionsCents' | 'valueTierCents'>>,
): number[] {
  if (b.valueOptionsCents && b.valueOptionsCents.length > 0) return b.valueOptionsCents
  return b.valueTierCents != null ? [b.valueTierCents] : []
}

export function isSingleValue(cents: number[]): boolean {
  return cents.length === 1
}

export function formatValueOptions(cents: number[]): string {
  return cents.length === 0 ? '—' : cents.map((c) => formatCentsBRL(c)).join(' · ')
}

export function formatValueRange(cents: number[]): string {
  if (cents.length === 0) return '—'
  if (cents.length === 1) return formatCentsBRL(cents[0])
  return `${formatCentsBRL(cents[0])} a ${formatCentsBRL(cents[cents.length - 1])}`
}
