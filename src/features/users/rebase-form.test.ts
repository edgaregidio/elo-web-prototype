import { describe, expect, it } from 'vitest'
import { collidesWithServer, pendingEmailState, rebaseForm } from './rebase-form'

describe('rebaseForm', () => {
  const base = { name: 'Ana', email: 'ana@example.com', phone: '', active: true }

  it('campo intocado segue o servidor; campo editado fica', () => {
    const current = { ...base, name: 'Ana Editada' }
    const next = { ...base, name: 'Ana Servidor', phone: '11988887777', active: false }
    expect(rebaseForm(current, base, next)).toEqual({
      name: 'Ana Editada',
      email: 'ana@example.com',
      phone: '11988887777',
      active: false,
    })
  })

  it('e-mail com espaço nas pontas conta como intocado (a mesma regra do PATCH)', () => {
    const current = { ...base, email: ' ana@example.com ' }
    const next = { ...base, email: 'nova@example.com' }
    expect(rebaseForm(current, base, next).email).toBe('nova@example.com')
  })

  it('e-mail editado de verdade fica', () => {
    const current = { ...base, email: 'outra@example.com' }
    const next = { ...base, email: 'nova@example.com' }
    expect(rebaseForm(current, base, next).email).toBe('outra@example.com')
  })

  it('espaço nas pontas só é ignorado no e-mail', () => {
    const current = { ...base, name: ' Ana ' }
    const next = { ...base, name: 'Ana Servidor' }
    expect(rebaseForm(current, base, next).name).toBe(' Ana ')
  })
})

describe('rebaseForm — troca de e-mail pendente aplicada (PP-250)', () => {
  const base = { name: 'Ana', email: 'ana@example.com' }

  it('a troca pendente nova é o endereço digitado aqui: o campo volta ao e-mail do servidor', () => {
    const current = { name: 'Ana', email: ' Novo@example.com ' }
    expect(
      rebaseForm(
        current,
        base,
        base,
        pendingEmailState(current, base, { previous: null, next: 'novo@example.com' }),
      ).email,
    ).toBe('ana@example.com')
  })

  it('outra troca (ou nenhuma mudança na pendência): o digitado fica', () => {
    const current = { name: 'Ana', email: 'novo@example.com' }
    expect(
      rebaseForm(
        current,
        base,
        base,
        pendingEmailState(current, base, { previous: null, next: 'outro@example.com' }),
      ).email,
    ).toBe('novo@example.com')
    expect(
      rebaseForm(
        current,
        base,
        base,
        pendingEmailState(current, base, {
          previous: 'novo@example.com',
          next: 'novo@example.com',
        }),
      ).email,
    ).toBe('novo@example.com')
    expect(rebaseForm(current, base, base).email).toBe('novo@example.com')
  })
})

describe('collidesWithServer — troca de e-mail pendente (PP-250)', () => {
  const base = { name: 'Ana', email: 'ana@example.com' }

  it('e-mail editado aqui + troca pendente nova no servidor: colide (o `email` nem mudou)', () => {
    const current = { ...base, email: 'y@example.com' }
    expect(
      collidesWithServer(
        current,
        base,
        base,
        pendingEmailState(current, base, { previous: null, next: 'x@example.com' }),
      ),
    ).toBe(true)
  })

  it('troca pendente substituída por outra também colide', () => {
    const current = { ...base, email: 'y@example.com' }
    expect(
      collidesWithServer(
        current,
        base,
        base,
        pendingEmailState(current, base, {
          previous: 'w@example.com',
          next: 'x@example.com',
        }),
      ),
    ).toBe(true)
  })

  it('sem editar o e-mail aqui, a troca pendente nova não colide', () => {
    const current = { ...base, name: 'Ana Editada' }
    expect(
      collidesWithServer(
        current,
        base,
        base,
        pendingEmailState(current, base, { previous: null, next: 'x@example.com' }),
      ),
    ).toBe(false)
  })

  it('e-mail editado, mas a troca pendente é a mesma (ou ausente = nenhuma): não colide', () => {
    const current = { ...base, email: 'y@example.com' }
    expect(
      collidesWithServer(
        current,
        base,
        base,
        pendingEmailState(current, base, {
          previous: 'x@example.com',
          next: ' x@example.com ',
        }),
      ),
    ).toBe(false)
    expect(
      collidesWithServer(
        current,
        base,
        base,
        pendingEmailState(current, base, { previous: undefined, next: null }),
      ),
    ).toBe(false)
    expect(collidesWithServer(current, base, base)).toBe(false)
  })

  it('a troca pendente nova é o próprio endereço digitado aqui (PATCH aplicado, resposta perdida): não colide', () => {
    const current = { ...base, email: ' Novo@example.com ' }
    expect(
      collidesWithServer(
        current,
        base,
        base,
        pendingEmailState(current, base, { previous: null, next: 'novo@example.com' }),
      ),
    ).toBe(false)
    // Outro endereço continua colidindo.
    expect(
      collidesWithServer(
        current,
        base,
        base,
        pendingEmailState(current, base, { previous: null, next: 'outro@example.com' }),
      ),
    ).toBe(true)
  })
})
