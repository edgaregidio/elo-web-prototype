import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PasswordStateBadge } from './PasswordStateBadge'
import type { User } from './types/user.types'

const RECEIVED = new Date('2026-10-08T12:00:00.000Z').getTime()
const HOUR = 60 * 60 * 1000
const HOUR_S = 60 * 60

const aUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'u-1',
    login: 'user@example.com',
    mustChangePassword: false,
    temporaryPasswordExpiresAt: null,
    temporaryPasswordExpiresInSeconds: null,
    ...overrides,
  }) as User

const temporary = aUser({
  mustChangePassword: true,
  temporaryPasswordExpiresAt: new Date(RECEIVED + HOUR).toISOString(),
  temporaryPasswordExpiresInSeconds: HOUR_S,
})

const noBadge = () => {
  expect(screen.queryByText('Senha temporária')).toBeNull()
  expect(screen.queryByText('Troca pendente')).toBeNull()
  expect(screen.queryByText('Temporária vencida')).toBeNull()
}

describe('PasswordStateBadge (PR #119, achados 3 e 6)', () => {
  it('nenhum badge quando o usuário não precisa trocar a senha', () => {
    render(<PasswordStateBadge user={aUser()} nowMs={RECEIVED} receivedAtMs={RECEIVED} />)
    noBadge()
  })

  it('"Troca pendente" com nowMs desconhecido (null), quando não há validade a comparar', () => {
    render(
      <PasswordStateBadge
        user={aUser({ mustChangePassword: true })}
        nowMs={null}
        receivedAtMs={RECEIVED}
      />,
    )
    expect(screen.getByText('Troca pendente')).toBeInTheDocument()
  })

  it('nenhum badge com nowMs desconhecido (null) quando a resposta depende do relógio', () => {
    render(<PasswordStateBadge user={temporary} nowMs={null} receivedAtMs={RECEIVED} />)
    noBadge()
  })

  it('"Senha temporária" antes de os segundos recebidos passarem', () => {
    render(<PasswordStateBadge user={temporary} nowMs={RECEIVED} receivedAtMs={RECEIVED} />)
    expect(screen.getByText('Senha temporária')).toBeInTheDocument()
  })

  it('"Temporária vencida" depois que os segundos recebidos passam', () => {
    render(
      <PasswordStateBadge user={temporary} nowMs={RECEIVED + HOUR + 1} receivedAtMs={RECEIVED} />,
    )
    expect(screen.getByText('Temporária vencida')).toBeInTheDocument()
    expect(screen.queryByText('Troca pendente')).toBeNull()
  })
})
