import { describe, expect, it } from 'vitest'
import { baseAfterWrite } from './base-after-write'

describe('baseAfterWrite', () => {
  const previous = { name: 'Ana', email: '', phone: '', roleId: 'r1', isActive: true }
  const sent = {
    name: 'ana souza',
    email: 'Ana@X.com',
    phone: '119',
    roleId: 'r2',
    isActive: false,
  }

  it('enviado nos campos do corpo; o anterior nos outros', () => {
    expect(baseAfterWrite(previous, sent, { name: 'ana souza', active: false })).toEqual({
      name: 'ana souza',
      email: '',
      phone: '',
      roleId: 'r1',
      isActive: false,
    })
  })

  it('campo do corpo com outro nome no formulário (`establishmentId` → `partnerId`, `pagana` → `isPagana`)', () => {
    expect(
      baseAfterWrite(
        { partnerId: 'est-1', isPagana: true },
        { partnerId: 'est-2', isPagana: false },
        { establishmentId: 'est-2', pagana: false },
      ),
    ).toEqual({ partnerId: 'est-2', isPagana: false })
  })

  it('campo do corpo que o formulário não tem fica de fora', () => {
    expect(baseAfterWrite(previous, sent, { pagana: false })).toEqual(previous)
  })

  it('não altera a base anterior', () => {
    const before = { ...previous }
    baseAfterWrite(previous, sent, { name: 'x' })
    expect(previous).toEqual(before)
  })
})
