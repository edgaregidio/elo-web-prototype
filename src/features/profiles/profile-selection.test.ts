import { describe, expect, it } from 'vitest'
import { removePermissions, selectPermission, type ProfileSelection } from './profile-selection'

const requires: Record<string, string[]> = { c: ['b'], b: ['a'], d: [] }
const requiresOf = (name: string) => requires[name] ?? []
const empty: ProfileSelection = { permissions: [], autoAdded: new Set() }

describe('profile-selection (PP-473 AC2)', () => {
  it('marcar traz o fecho dos pré-requisitos como automáticos', () => {
    const next = selectPermission(empty, 'c', requiresOf)
    expect(next.permissions).toEqual(['c', 'b', 'a'])
    expect([...next.autoAdded].sort()).toEqual(['a', 'b'])
  })

  it('é puro: chamar duas vezes com a mesma entrada dá o mesmo resultado', () => {
    const base: ProfileSelection = { permissions: ['c', 'b', 'a'], autoAdded: new Set(['a', 'b']) }
    const first = removePermissions(base, ['c'], requiresOf)
    const second = removePermissions(base, ['c'], requiresOf)
    expect(first).toEqual(second)
    expect(first.selection.permissions).toEqual([])
    expect(base.permissions).toEqual(['c', 'b', 'a'])
  })

  it('o marcado à mão fica; as dependentes saem e vêm em `cascaded`', () => {
    const base: ProfileSelection = { permissions: ['a', 'c', 'b', 'd'], autoAdded: new Set(['b']) }
    const { selection, cascaded } = removePermissions(base, ['a'], requiresOf)
    expect(selection.permissions).toEqual(['d'])
    expect(cascaded.sort()).toEqual(['b', 'c'])
    const kept = removePermissions(base, ['c'], requiresOf)
    expect(kept.selection.permissions).toEqual(['a', 'd'])
    expect(kept.cascaded).toEqual([])
  })

  it('tirar o que não está marcado não muda nada', () => {
    expect(removePermissions(empty, ['x'], requiresOf)).toEqual({ selection: empty, cascaded: [] })
  })
})
