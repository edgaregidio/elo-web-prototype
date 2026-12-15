import type { PageResult } from '../../types/pagination.types'

export function paginate<T>(
  items: T[],
  searchParams: URLSearchParams,
  defaultLimit = 20,
): PageResult<T> {
  const rawLimit = searchParams.get('limit')
  const rawOffset = searchParams.get('offset')
  const limit = rawLimit !== null && Number.isFinite(Number(rawLimit)) ? Math.max(1, Number(rawLimit)) : defaultLimit
  const offset = rawOffset !== null && Number.isFinite(Number(rawOffset)) ? Math.max(0, Number(rawOffset)) : 0
  return {
    items: items.slice(offset, offset + limit),
    total: items.length,
    limit,
    offset,
  }
}

export function normalizeText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function matchesSearch(search: string | null, fields: Array<string | null | undefined>): boolean {
  const query = normalizeText(search)
  if (!query) return true
  return fields.some((field) => normalizeText(field).includes(query))
}

export function parseBooleanParam(value: string | null): boolean | null {
  if (value === 'true' || value === '1') return true
  if (value === 'false' || value === '0') return false
  return null
}

export function getMultiParam(searchParams: URLSearchParams, key: string): string[] {
  return searchParams
    .getAll(key)
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean)
}

export function sortItems<T>(
  items: T[],
  sortParam: string | null,
  getters: Record<string, (item: T) => string | number | boolean | null | undefined>,
): T[] {
  if (!sortParam) return items
  const [rawField, rawDir] = sortParam.split(':')
  const desc = rawField.startsWith('-') || rawDir?.toLowerCase() === 'desc'
  const field = rawField.replace(/^-/, '')
  const getter = getters[field]
  if (!getter) return items

  return [...items].sort((a, b) => {
    const va = getter(a)
    const vb = getter(b)
    if (va == null && vb == null) return 0
    if (va == null) return 1
    if (vb == null) return -1
    let cmp = 0
    if (typeof va === 'number' && typeof vb === 'number') {
      cmp = va - vb
    } else if (typeof va === 'boolean' && typeof vb === 'boolean') {
      cmp = Number(va) - Number(vb)
    } else {
      cmp = String(va).localeCompare(String(vb), 'pt-BR', { sensitivity: 'base' })
    }
    return desc ? -cmp : cmp
  })
}
