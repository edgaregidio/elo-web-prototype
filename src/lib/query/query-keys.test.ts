import { describe, expect, it } from 'vitest'
import { queryKeys } from './query-keys'

/**
 * PP-245: `list(params)` tem que ser uma EXTENSÃO de `lists()` — é isso que
 * garante que invalidar por `lists()` (sem params) casa, por prefixo, com
 * toda chamada real de `list(params)` em cache. `undefined` no lugar de
 * `params` (chamar `list()` sem argumento, o bug original) NÃO serve pra
 * invalidar: o TanStack exige igualdade exata naquela posição, e
 * `undefined !== { ...params reais }`.
 */
describe('queryKeys — lists() é prefixo de list(params) (PP-245)', () => {
  const entities = [
    { name: 'establishments', keys: queryKeys.establishments },
    { name: 'vouchers', keys: queryKeys.vouchers },
    { name: 'beneficiaries', keys: queryKeys.beneficiaries },
    { name: 'benefits', keys: queryKeys.benefits },
    { name: 'companies', keys: queryKeys.companies },
    { name: 'statements', keys: queryKeys.statements },
    { name: 'users', keys: queryKeys.users },
  ] as const

  // `{ establishment: 'e1' }` serve pros dois formatos de `list(params)` desta
  // suíte: `Record<string, unknown>` (maioria) e o tipo mais estrito de
  // `statements.list`, que só aceita `establishment`/`period`/`status`.
  it.each(entities)('$name: lists() é um prefixo estrito de list(params)', ({ keys }) => {
    const prefix = keys.lists()
    const withParams = keys.list({ establishment: 'e1' })
    expect(withParams.slice(0, prefix.length)).toEqual(prefix)
    expect(withParams.length).toBeGreaterThan(prefix.length)
  })

  it.each(entities)('$name: lists() não muda com os params (é um prefixo fixo)', ({ keys }) => {
    expect(keys.list({ establishment: 'e1' }).slice(0, keys.lists().length)).toEqual(keys.lists())
    expect(keys.list(undefined).slice(0, keys.lists().length)).toEqual(keys.lists())
  })

  it('establishments.list() sem argumento NÃO é igual a lists() (o bug original)', () => {
    // Documenta por que `invalidateQueries({ queryKey: establishments.list() })`
    // nunca batia com a lista real em cache: o terceiro elemento é `undefined`,
    // não ausente — `exact: false` do TanStack precisa dos elementos até esse
    // ponto IGUAIS, e `undefined !== { search: 'x' }`.
    const buggy = queryKeys.establishments.list()
    const fixed = queryKeys.establishments.lists()
    expect(buggy).not.toEqual(fixed)
    expect(buggy.length).toBe(fixed.length + 1)
    expect(buggy[buggy.length - 1]).toBeUndefined()
  })
})
