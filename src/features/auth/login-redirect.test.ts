import { describe, expect, it } from 'vitest'
import { loginRedirectTarget } from './login-redirect'

const from = (value: unknown) => ({ from: value })

describe('loginRedirectTarget', () => {
  it('mantém um caminho interno com query e hash', () => {
    expect(loginRedirectTarget(from({ pathname: '/parceiros', search: '?q=x', hash: '' }))).toBe(
      '/parceiros?q=x',
    )
    expect(
      loginRedirectTarget(from({ pathname: '/usuarios/u1', search: '?a=1', hash: '#d' })),
    ).toBe('/usuarios/u1?a=1#d')
  })

  it.each([
    ['//evil.com', { pathname: '//evil.com', search: '', hash: '' }],
    ['https://evil.com', { pathname: 'https://evil.com', search: '', hash: '' }],
    ['//', { pathname: '//', search: '', hash: '' }],
    ['/\\evil.com', { pathname: '/\\evil.com', search: '', hash: '' }],
    ['/\t/evil.com', { pathname: '/\t/evil.com', search: '', hash: '' }],
    ['/\n/evil.com', { pathname: '/\n/evil.com', search: '', hash: '' }],
    ['/\r/evil.com', { pathname: '/\r/evil.com', search: '', hash: '' }],
    ['caminho relativo', { pathname: 'parceiros' }],
    ['pathname vazio', { pathname: '' }],
    ['pathname não-string', { pathname: 42 }],
    ['/login', { pathname: '/login', search: '?x=1' }],
  ])('rejeita %s → /', (_, value) => {
    expect(loginRedirectTarget(from(value))).toBe('/')
  })

  it.each([
    ['state nulo', null],
    ['state indefinido', undefined],
    ['state string', 'oi'],
    ['sem from', {}],
    ['from string', { from: '/parceiros' }],
    ['from nulo', { from: null }],
  ])('sem from válido (%s) → /', (_, state) => {
    expect(loginRedirectTarget(state)).toBe('/')
  })

  it('ignora search e hash que não são string', () => {
    expect(loginRedirectTarget(from({ pathname: '/vouchers', search: 1, hash: {} }))).toBe(
      '/vouchers',
    )
  })
})
