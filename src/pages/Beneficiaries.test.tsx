import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { Beneficiaries } from './Beneficiaries'
import type { Beneficiary } from '../features/beneficiaries/types/beneficiary.types'

function beneficiary(overrides: Partial<Beneficiary>): Beneficiary {
  return {
    id: 'ben-1',
    kind: 'COUPLE',
    name: 'Maria e João',
    phone: null,
    email: 'maria@example.com',
    profile: { partnerOneName: 'Maria', partnerTwoName: 'João' },
    source: 'TSE',
    sync: { status: 'SYNCED', requestedAt: null, error: null },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const pendingBeneficiary = beneficiary({
  id: 'ben-pending',
  name: 'Ana e Pedro',
  sync: { status: 'PENDING', requestedAt: '2026-01-01T00:00:00.000Z', error: null },
})

const conflictBeneficiary = beneficiary({
  id: 'ben-conflict',
  name: 'Carla e Bruno',
  sync: {
    status: 'CONFLICT',
    requestedAt: '2026-01-01T00:00:00.000Z',
    error: 'COUPLE_PHONE_NOT_BRAZILIAN',
  },
})

const syncedBeneficiary = beneficiary({
  id: 'ben-synced',
  name: 'Rita e Tiago',
})

vi.mock('../features/beneficiaries/api/beneficiaries-api', () => ({
  listBeneficiaries: vi.fn(() =>
    Promise.resolve({
      items: [pendingBeneficiary, conflictBeneficiary, syncedBeneficiary],
      total: 3,
      limit: 10,
      offset: 0,
    }),
  ),
  createBeneficiary: vi.fn(),
  updateBeneficiary: vi.fn(),
}))

vi.mock('../features/benefits/api/benefits-api', () => ({
  listBenefits: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  getBenefit: vi.fn(),
}))

vi.mock('../features/vouchers/api/vouchers-api', () => ({
  issueVoucher: vi.fn(),
  sendVoucherEmail: vi.fn(),
}))

describe('Beneficiaries', () => {
  it('mostra "Sincronizando com o TSE" para uma linha PENDING', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText('Sincronizando com o TSE')).toBeInTheDocument()
  })

  it('mostra "Falhou: <erro>" e o botão "Tentar de novo" para uma linha CONFLICT', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText('Falhou: COUPLE_PHONE_NOT_BRAZILIAN')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /tentar de novo/i })).toBeInTheDocument()
  })

  it('não mostra selo novo nem botão para uma linha SYNCED', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    // A tela tem linhas PENDING/CONFLICT também, então a ausência precisa ser
    // verificada DENTRO da linha SYNCED, não na página inteira.
    const nomeCell = await screen.findByText(syncedBeneficiary.name)
    const linha = nomeCell.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')

    expect(within(linha).queryByText('Sincronizando com o TSE')).not.toBeInTheDocument()
    expect(within(linha).queryByText(/^Falhou/)).not.toBeInTheDocument()
    expect(within(linha).queryByRole('button', { name: /tentar de novo/i })).not.toBeInTheDocument()
  })

  it('clicar em "Tentar de novo" reabre o editor com os dados do beneficiário', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    const botao = await screen.findByRole('button', { name: /tentar de novo/i })
    fireEvent.click(botao)

    expect(await screen.findByText('Editar Beneficiário')).toBeInTheDocument()
  })
})
