import { describe, expect, it } from 'vitest'
import { accountOf } from './account-of'
import type { User } from './types/user.types'

const user = (overrides: Partial<User> = {}): User =>
  ({
    id: 'u-1',
    login: 'ana@example.com',
    name: 'Ana',
    email: 'ana@example.com',
    phone: '11988887777',
    appAccessEnabled: false,
    roleId: 'role-1',
    establishmentId: 'est-1',
    pagana: true,
    active: true,
    ...overrides,
  }) as User

describe('accountOf', () => {
  it('mapeia a conta do servidor para o formulário', () => {
    expect(accountOf(user(), 'role-1')).toEqual({
      partnerId: 'est-1',
      name: 'Ana',
      email: 'ana@example.com',
      phone: '11988887777',
      appAccessEnabled: false,
      roleId: 'role-1',
      isPagana: true,
      isActive: true,
    })
  })

  it('sem nome, usa o login; `null` vira vazio', () => {
    const account = accountOf(user({ name: null, email: null, phone: null }), '')
    expect(account).toMatchObject({ name: 'ana@example.com', email: '', phone: '' })
  })

  it('campo omitido pela API: vale o da base; sem base, o vazio da criação', () => {
    const omitted = user({ phone: undefined, appAccessEnabled: undefined })
    expect(accountOf(omitted, '')).toMatchObject({ phone: '', appAccessEnabled: true })
    expect(accountOf(omitted, '', { phone: '1133334444', appAccessEnabled: false })).toMatchObject({
      phone: '1133334444',
      appAccessEnabled: false,
    })
  })
})
