import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { paganaUser, renderWithProviders } from '../../test/renderWithProviders'
import { OverviewSection } from './OverviewSection'

describe('OverviewSection', () => {
  it('mostra nome, e-mail, perfil e vínculo direto da sessão', () => {
    renderWithProviders(<OverviewSection />, {
      user: paganaUser({
        name: 'Maria Silva',
        email: 'maria@exemplo.test',
        role: { name: 'Administrador GAV' },
        establishment: null,
        memberships: [{ company: { id: 'c1', name: 'GAV Resorts' }, allUnits: true, units: [] }],
      }),
    })

    expect(screen.getByText('Maria Silva')).toBeInTheDocument()
    expect(screen.getByText('maria@exemplo.test')).toBeInTheDocument()
    expect(screen.getByText('Administrador GAV')).toBeInTheDocument()
    expect(screen.getByText(/GAV Resorts/)).toBeInTheDocument()
  })

  it('parceiro (estabelecimento) mostra o vínculo pelo nome do estabelecimento', () => {
    renderWithProviders(<OverviewSection />, {
      user: paganaUser({
        name: 'Ana Operadora',
        email: null,
        establishment: { id: 'e1', name: 'Churrascaria Boi na Brasa' },
      }),
    })

    expect(screen.getByText('Churrascaria Boi na Brasa')).toBeInTheDocument()
    // Sem e-mail e sem perfil (role) definidos: as duas linhas caem no "—".
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2)
  })
})
