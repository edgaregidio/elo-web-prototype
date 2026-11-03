import { describe, expect, it } from 'vitest'
import { getFirstAllowedRoute, PARTNER_HOME } from './first-allowed-route'
import type { PermissionFlag } from './permissions.catalog'

const having =
  (...flags: PermissionFlag[]) =>
  (flag: PermissionFlag) =>
    flags.includes(flag)

describe('getFirstAllowedRoute', () => {
  it('sem partnerArea, segue a ordem das flags da central', () => {
    expect(getFirstAllowedRoute(having('canViewMonthlyHistory', 'canValidateVouchers'))).toBe(
      '/relatorios',
    )
    expect(getFirstAllowedRoute(having('canValidateVouchers'))).toBe('/consultar')
    expect(getFirstAllowedRoute(having())).toBe('/')
  })

  it('com partnerArea (PP-526), vai para /parceiro, sejam quais forem as flags', () => {
    expect(getFirstAllowedRoute(having('canValidateVouchers'), { partnerArea: true })).toBe(
      PARTNER_HOME,
    )
    expect(getFirstAllowedRoute(having(), { partnerArea: true })).toBe('/parceiro')
  })

  it('partnerArea: false não muda nada', () => {
    expect(getFirstAllowedRoute(having('canValidateVouchers'), { partnerArea: false })).toBe(
      '/consultar',
    )
  })
})
