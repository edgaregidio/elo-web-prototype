import { describe, expect, it } from 'vitest'
import { hasDashboardValueAccess } from './dashboard-value-access'

const canWith = (flags: string[]) => (requirement: unknown) =>
  typeof requirement === 'string' && flags.includes(requirement)

describe('hasDashboardValueAccess (PP-773/PP-829, espelho de hasDetailedVoucherTotalsAccess)', () => {
  it('central com canViewDetailedStatement: vê', () => {
    expect(hasDashboardValueAccess(canWith(['canViewDetailedStatement']), true)).toBe(true)
  })

  it('central só com canViewMonthlyHistory: não vê', () => {
    expect(hasDashboardValueAccess(canWith(['canViewMonthlyHistory']), true)).toBe(false)
  })

  it('conta de estabelecimento com canViewMonthlyHistory: vê o próprio valor', () => {
    expect(hasDashboardValueAccess(canWith(['canViewMonthlyHistory']), false)).toBe(true)
  })

  it('conta de estabelecimento sem nenhuma das duas: não vê', () => {
    expect(hasDashboardValueAccess(canWith(['canReadQrCodeAndCode']), false)).toBe(false)
  })
})
