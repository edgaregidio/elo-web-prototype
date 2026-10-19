// src/components/list/merge-column-preference.test.ts
import { describe, expect, it } from 'vitest'
import { mergeColumnPreference } from './merge-column-preference'

describe('mergeColumnPreference (PP-468)', () => {
  it('sem preferência salva: ordem autoral, tudo visível', () => {
    const result = mergeColumnPreference({
      authoredIds: ['name', 'status', 'actions'],
      essentialIds: ['actions'],
      saved: undefined,
    })
    expect(result.columnOrder).toEqual(['name', 'status', 'actions'])
    expect(result.columnVisibility).toEqual({})
  })

  it('aplica ordem e ocultação salvas', () => {
    const result = mergeColumnPreference({
      authoredIds: ['name', 'status', 'actions'],
      essentialIds: ['actions'],
      saved: { columnOrder: ['status', 'name', 'actions'], hiddenColumns: ['status'] },
    })
    expect(result.columnOrder).toEqual(['status', 'name', 'actions'])
    expect(result.columnVisibility).toEqual({ status: false })
  })

  it('descarta id salvo que não existe mais entre as colunas autorais', () => {
    const result = mergeColumnPreference({
      authoredIds: ['name', 'actions'],
      essentialIds: ['actions'],
      saved: { columnOrder: ['name', 'removed-column', 'actions'], hiddenColumns: [] },
    })
    expect(result.columnOrder).toEqual(['name', 'actions'])
  })

  it('anexa ao final uma coluna autoral nova que a preferência salva não conhece', () => {
    const result = mergeColumnPreference({
      authoredIds: ['name', 'status', 'actions', 'newColumn'],
      essentialIds: ['actions'],
      saved: { columnOrder: ['status', 'name', 'actions'], hiddenColumns: [] },
    })
    expect(result.columnOrder).toEqual(['status', 'name', 'actions', 'newColumn'])
  })

  it('coluna essencial nunca some mesmo se listada em hiddenColumns', () => {
    const result = mergeColumnPreference({
      authoredIds: ['name', 'actions'],
      essentialIds: ['actions'],
      saved: { columnOrder: ['name', 'actions'], hiddenColumns: ['actions'] },
    })
    expect(result.columnVisibility.actions).not.toBe(false)
  })

  it('coluna essencial some do columnOrder salvo (passou a existir depois) é readicionada', () => {
    const result = mergeColumnPreference({
      authoredIds: ['name', 'status', 'actions'],
      essentialIds: ['actions'],
      saved: { columnOrder: ['name', 'status'], hiddenColumns: [] },
    })
    expect(result.columnOrder).toEqual(['name', 'status', 'actions'])
  })
})
