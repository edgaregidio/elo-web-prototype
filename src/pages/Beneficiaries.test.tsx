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

// PJ em CONFLICT: é o único caso que hoje tem editor pronto (o ramo do modal
// que edita PJ), então é o único que ganha o botão "Tentar de novo".
const companyConflictBeneficiary = beneficiary({
  id: 'ben-company-conflict',
  kind: 'COMPANY',
  name: 'Padaria Bela Vista',
  profile: { classification: 'UNKNOWN', document: null, legalName: null },
  sync: {
    status: 'CONFLICT',
    requestedAt: '2026-01-01T00:00:00.000Z',
    error: 'ALGUM_ERRO_PJ',
  },
})

// Casal em CONFLICT: o selo tem que aparecer (o operador precisa SABER que
// falhou), mas o botão não — reabrir o editor hoje cairia no ramo PJ-shaped
// do modal contra um casal (ver o guard em Beneficiaries.tsx). Fica assim
// até o Task 3 trazer o editor de casal.
const coupleConflictBeneficiary = beneficiary({
  id: 'ben-couple-conflict',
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
      items: [
        pendingBeneficiary,
        companyConflictBeneficiary,
        coupleConflictBeneficiary,
        syncedBeneficiary,
      ],
      total: 4,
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

  it('PJ em CONFLICT mostra "Falhou: <erro>" e "Tentar de novo" abre o editor PJ', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText('Falhou: ALGUM_ERRO_PJ')).toBeInTheDocument()

    const botao = screen.getByRole('button', { name: /tentar de novo/i })
    fireEvent.click(botao)

    // Confirma que abriu o ramo PJ do editor, não só "algum modal" — é o
    // campo PJ-shaped que pegaria a regressão se o guard de `kind` sumisse.
    expect(await screen.findByText('Editar Beneficiário')).toBeInTheDocument()
    expect(screen.getByText('Razão social')).toBeInTheDocument()
    expect(screen.getByText('Classificação')).toBeInTheDocument()
  })

  it('casal em CONFLICT mostra "Falhou: <erro>" mas SEM o botão "Tentar de novo"', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    const selo = await screen.findByText('Falhou: COUPLE_PHONE_NOT_BRAZILIAN')
    const linha = selo.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')

    // O editor de casal não existe ainda (Task 3): mostrar o botão aqui
    // abriria o ramo PJ-shaped do modal contra um casal.
    expect(within(linha).queryByRole('button', { name: /tentar de novo/i })).not.toBeInTheDocument()
  })

  it('não mostra selo novo nem botão para uma linha SYNCED', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    // A tela tem outras linhas PENDING/CONFLICT também, então a ausência
    // precisa ser verificada DENTRO da linha SYNCED, não na página inteira.
    const nomeCell = await screen.findByText(syncedBeneficiary.name)
    const linha = nomeCell.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')

    expect(within(linha).queryByText('Sincronizando com o TSE')).not.toBeInTheDocument()
    expect(within(linha).queryByText(/^Falhou/)).not.toBeInTheDocument()
    expect(within(linha).queryByRole('button', { name: /tentar de novo/i })).not.toBeInTheDocument()
  })
})
