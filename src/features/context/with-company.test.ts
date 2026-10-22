import { describe, expect, it } from 'vitest'
import { withCompany } from './with-company'

describe('withCompany', () => {
  it('sem empresa devolve o destino como está', () => {
    expect(withCompany('/vouchers', null)).toBe('/vouchers')
  })

  it('acrescenta ?empresa= ou &empresa= conforme o destino já tenha query', () => {
    expect(withCompany('/vouchers', 'c1')).toBe('/vouchers?empresa=c1')
    expect(withCompany('/vouchers?q=a', 'c1')).toBe('/vouchers?q=a&empresa=c1')
  })

  it('repassa ?empresa=todas ("Todas as empresas") sem tratá-lo como ausente', () => {
    expect(withCompany('/vouchers?q=a', 'todas')).toBe('/vouchers?q=a&empresa=todas')
  })
})
