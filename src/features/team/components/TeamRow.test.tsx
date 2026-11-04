import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TeamRow } from './TeamRow'
import { teamBadges } from '../team-badges'
import type { TeamMember } from '../types/team.types'

const member = (extra: Partial<TeamMember> = {}): TeamMember => ({
  id: 'u1',
  name: 'Maria Souza',
  login: 'maria@loja.com',
  email: 'maria@loja.com',
  pendingEmail: null,
  emailVerified: true,
  phone: null,
  profile: { name: 'PARTNER_OPERATOR', label: 'Operador' },
  active: true,
  appAccessEnabled: true,
  ...extra,
})

const labels = (m: TeamMember) => teamBadges(m).map((b) => b.label)

describe('TeamRow (PP-646)', () => {
  it('operador ativo, com acesso e e-mail validado: só "Ativo"', () => {
    expect(labels(member())).toEqual(['Ativo'])
  })

  it('inativo', () => {
    expect(labels(member({ active: false }))).toEqual(['Inativo'])
  })

  it('appAccessEnabled === false: "Sem acesso ao aplicativo móvel"', () => {
    expect(labels(member({ appAccessEnabled: false }))).toContain('Sem acesso ao aplicativo móvel')
  })

  it('pendingEmail: "E-mail pendente"', () => {
    expect(labels(member({ pendingEmail: 'novo@loja.com' }))).toContain('E-mail pendente')
  })

  it('emailVerified === false: "E-mail não validado"; ausente não conta', () => {
    expect(labels(member({ emailVerified: false }))).toContain('E-mail não validado')
    expect(labels(member({ emailVerified: undefined }))).not.toContain('E-mail não validado')
  })

  it('email === null: "Sem e-mail" (e nunca "não validado" junto)', () => {
    const result = labels(member({ email: null, emailVerified: false }))
    expect(result).toContain('Sem e-mail')
    expect(result).not.toContain('E-mail não validado')
  })

  it('mostra nome e e-mail; sem nome, o e-mail vira o nome (sem repetir)', () => {
    const { unmount } = render(<TeamRow member={member()} />)
    expect(screen.getByText('Maria Souza')).toBeInTheDocument()
    expect(screen.getByText('maria@loja.com')).toBeInTheDocument()
    unmount()
    render(<TeamRow member={member({ name: null })} />)
    expect(screen.getAllByText('maria@loja.com')).toHaveLength(1)
  })
})
