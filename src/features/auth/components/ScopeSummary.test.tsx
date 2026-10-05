import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders'
import type { Membership, User } from '../types/auth.types'
import { ScopeSummary } from './ScopeSummary'

const PAR = { id: 'c-par', name: 'PORTO ALTO RESORT' }

function central(overrides: Partial<User>): User {
  return {
    id: 'u1',
    tenant: 'gav',
    establishmentId: null,
    establishment: null,
    permissions: [],
    pagana: false,
    ...overrides,
  }
}

function membership(overrides: Partial<Membership>): Membership {
  return { company: PAR, allUnits: false, units: [], ...overrides }
}

describe('ScopeSummary', () => {
  it('1 sala: "PORTO ALTO RESORT · GRAMADO - DIA" e o popover lista empresa → sala', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScopeSummary />, {
      user: central({
        memberships: [membership({ units: [{ id: 'u-dia', name: 'GRAMADO - DIA' }] })],
      }),
    })

    const trigger = screen.getByRole('button', { name: /PORTO ALTO RESORT · GRAMADO - DIA/ })
    await user.click(trigger)

    const panel = await screen.findByRole('dialog', { name: 'Escopo da conta' })
    expect(within(panel).getByText('PORTO ALTO RESORT')).toBeInTheDocument()
    expect(within(panel).getByText('GRAMADO - DIA')).toBeInTheDocument()
  })

  it('5 salas: "PORTO ALTO RESORT · 5 salas" e o popover lista as cinco', async () => {
    const user = userEvent.setup()
    const names = ['DIA', 'NOITE', 'CASA LUGANO', 'HORTÊNSIAS', 'LUGUITO']
    renderWithProviders(<ScopeSummary />, {
      user: central({
        memberships: [membership({ units: names.map((n) => ({ id: n, name: `GRAMADO - ${n}` })) })],
      }),
    })

    await user.click(screen.getByRole('button', { name: /PORTO ALTO RESORT · 5 salas/ }))

    const panel = await screen.findByRole('dialog', { name: 'Escopo da conta' })
    for (const n of names) {
      expect(within(panel).getByText(`GRAMADO - ${n}`)).toBeInTheDocument()
    }
  })

  it('7 empresas inteiras: "7 empresas · todas as salas" e cada empresa marcada como inteira', async () => {
    const user = userEvent.setup()
    const memberships = Array.from({ length: 7 }, (_, i) =>
      membership({ company: { id: `c${i}`, name: `EMPRESA ${i}` }, allUnits: true }),
    )
    renderWithProviders(<ScopeSummary />, { user: central({ memberships }) })

    await user.click(screen.getByRole('button', { name: /7 empresas · todas as salas/ }))

    const panel = await screen.findByRole('dialog', { name: 'Escopo da conta' })
    expect(within(panel).getByText('EMPRESA 0')).toBeInTheDocument()
    expect(within(panel).getByText('EMPRESA 6')).toBeInTheDocument()
    expect(within(panel).getAllByText('Empresa inteira')).toHaveLength(7)
  })

  it('pagana sem vínculo: "Acesso irrestrito", sem popover', () => {
    renderWithProviders(<ScopeSummary />, { user: central({ pagana: true, memberships: [] }) })

    expect(screen.getByText('Acesso irrestrito')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('central sem vínculo: "Sem vínculo", sem popover', () => {
    renderWithProviders(<ScopeSummary />, { user: central({ memberships: [] }) })

    expect(screen.getByText('Sem vínculo')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('conta de parceiro: o nome do estabelecimento', () => {
    renderWithProviders(<ScopeSummary />, {
      user: central({
        establishmentId: 'e1',
        establishment: { id: 'e1', name: 'RESTAURANTE CALDINHO DO NENEM' },
        memberships: [],
      }),
    })

    expect(screen.getByText('RESTAURANTE CALDINHO DO NENEM')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('antes do /auth/me responder não mostra nada', () => {
    const { container } = renderWithProviders(<ScopeSummary />, { user: central({}) })

    expect(container).toBeEmptyDOMElement()
  })
})
