import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PasswordStateBadge } from './PasswordStateBadge'
import type { User } from './types/user.types'

const NOW = new Date('2026-10-08T12:00:00.000Z').getTime()
const HOUR = 60 * 60 * 1000

const aUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'u-1',
    login: 'user@example.com',
    mustChangePassword: false,
    temporaryPasswordExpiresAt: null,
    ...overrides,
  }) as User

describe('PasswordStateBadge (PR #119, achados 3 e 6)', () => {
  it('nenhum badge quando o usuário não precisa trocar a senha', () => {
    render(<PasswordStateBadge user={aUser()} nowMs={NOW} />)
    expect(screen.queryByText('Senha temporária')).toBeNull()
    expect(screen.queryByText('Troca pendente')).toBeNull()
  })

  it('"Troca pendente" com nowMs desconhecido (null), quando não há validade a comparar', () => {
    render(
      <PasswordStateBadge
        user={aUser({ mustChangePassword: true, temporaryPasswordExpiresAt: null })}
        nowMs={null}
      />,
    )
    expect(screen.getByText('Troca pendente')).toBeInTheDocument()
  })

  it('nenhum badge com nowMs desconhecido (null) quando a resposta depende do relógio', () => {
    render(
      <PasswordStateBadge
        user={aUser({
          mustChangePassword: true,
          temporaryPasswordExpiresAt: new Date(NOW + HOUR).toISOString(),
        })}
        nowMs={null}
      />,
    )
    expect(screen.queryByText('Senha temporária')).toBeNull()
    expect(screen.queryByText('Troca pendente')).toBeNull()
  })

  it('"Senha temporária" com o relógio conhecido e validade futura', () => {
    render(
      <PasswordStateBadge
        user={aUser({
          mustChangePassword: true,
          temporaryPasswordExpiresAt: new Date(NOW + HOUR).toISOString(),
        })}
        nowMs={NOW}
      />,
    )
    expect(screen.getByText('Senha temporária')).toBeInTheDocument()
  })

  it('"Troca pendente" com o relógio conhecido e validade já vencida', () => {
    render(
      <PasswordStateBadge
        user={aUser({
          mustChangePassword: true,
          temporaryPasswordExpiresAt: new Date(NOW - HOUR).toISOString(),
        })}
        nowMs={NOW}
      />,
    )
    expect(screen.getByText('Troca pendente')).toBeInTheDocument()
  })
})
