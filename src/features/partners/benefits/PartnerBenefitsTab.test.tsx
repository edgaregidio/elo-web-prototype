import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { PartnerBenefitsTab } from './PartnerBenefitsTab'
import { ApiError } from '../../../lib/api/api-error'
import { listBenefits } from '../../benefits/api/benefits-api'
import type { Benefit } from '../../benefits/types/benefit.types'

vi.mock('../../benefits/api/benefits-api', () => ({ listBenefits: vi.fn() }))

let monetary = true
vi.mock('../../auth/hooks/use-permissions-catalog', () => {
  // O hook devolve a lista crua de `GET /permissions`. Uma referência por
  // valor de `monetary`, estável entre renders como a do TanStack.
  const cache = new Map<boolean, unknown>()
  const catalogFor = (exposes: boolean) => {
    if (!cache.has(exposes)) {
      const definitions = [
        {
          name: 'canManageMasterData',
          scope: 'gav',
          channel: 'web',
          exposesMonetaryTotals: exposes,
          description: '',
        },
      ]
      cache.set(exposes, definitions)
    }
    return cache.get(exposes)
  }
  return {
    usePermissionsCatalog: () => ({
      data: catalogFor(monetary),
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    }),
  }
})

function benefit(over: Partial<Benefit>): Benefit {
  return {
    id: 'b',
    name: 'Brinde',
    valueTierCents: 5000,
    establishment: null,
    defaultValidityDays: 30,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  }
}
const page = (items: Benefit[], total = items.length) => ({ items, total, limit: 10, offset: 0 })

function render() {
  return renderWithProviders(<PartnerBenefitsTab partnerId="p1" />, {
    user: paganaUser({ permissions: ['canManageMasterData'] }),
    initialEntries: ['/parceiros/p1/beneficios'],
  })
}

afterEach(() => {
  vi.mocked(listBenefits).mockReset()
  monetary = true
})

describe('PartnerBenefitsTab', () => {
  it('título usa o total da API e lista valor e validade', async () => {
    vi.mocked(listBenefits).mockResolvedValue(
      page(
        [benefit({ id: 'a', name: 'Corte', valueTierCents: 5000, defaultValidityDays: 30 })],
        42,
      ),
    )
    render()
    expect(await screen.findByText('Benefícios (42)')).toBeTruthy()
    expect(screen.getByText('Corte')).toBeTruthy()
    expect(screen.getByText(/50,00/)).toBeTruthy()
    expect(screen.getByText('30 dias')).toBeTruthy()
    expect(listBenefits).toHaveBeenCalledWith(expect.objectContaining({ establishment: 'p1' }))
  })

  it('sem valor nenhum (API antiga): "—" com o selo, nunca R$; validade ausente é traço', async () => {
    vi.mocked(listBenefits).mockResolvedValue(
      page([benefit({ name: 'Ref', valueTierCents: null, defaultValidityDays: null })]),
    )
    render()
    expect(await screen.findByText('Referência quantitativa')).toBeTruthy()
    expect(screen.queryByText(/R\$/)).toBeNull()
    // Um traço na coluna Valor, outro na Validade.
    expect(screen.getAllByText('—')).toHaveLength(2)
  })

  it('vários valores não é quantitativo: lista os valores, sem selo (PP-95)', async () => {
    vi.mocked(listBenefits).mockResolvedValue(
      page([
        benefit({
          name: 'Jantar',
          valueTierCents: null,
          valueOptionsCents: [5000, 8000],
          quantitativeReference: false,
        }),
      ]),
    )
    render()
    await screen.findByText('Jantar')
    expect(screen.getByText(/50,00/).textContent).toMatch(/50,00 · R\$\s*80,00/)
    expect(screen.queryByText('Referência quantitativa')).toBeNull()
  })

  it('quantitativeReference marca o benefício mesmo com valueTierCents preenchido (PP-95)', async () => {
    vi.mocked(listBenefits).mockResolvedValue(
      page([benefit({ name: 'Cortesia', valueTierCents: 0, quantitativeReference: true })]),
    )
    render()
    expect(await screen.findByText('Referência quantitativa')).toBeTruthy()
    expect(screen.queryByText(/R\$/)).toBeNull()
  })

  it('showsValue false: o valor continua e o selo "Valor oculto ao cliente" aparece (PP-95)', async () => {
    vi.mocked(listBenefits).mockResolvedValue(
      page([benefit({ name: 'Corte', valueTierCents: 5000, showsValue: false })]),
    )
    render()
    expect(await screen.findByText(/50,00/)).toBeTruthy()
    expect(screen.getByText('Valor oculto ao cliente')).toBeTruthy()
  })

  it('sem showsValue false não há selo; quantitativo nunca leva o selo de valor oculto', async () => {
    vi.mocked(listBenefits).mockResolvedValue(
      page([
        benefit({ id: 'a', name: 'Corte', valueTierCents: 5000 }),
        benefit({ id: 'b', name: 'Visível', valueTierCents: 7000, showsValue: true }),
        benefit({ id: 'c', name: 'Ref', valueTierCents: null, showsValue: false }),
      ]),
    )
    render()
    await screen.findByText('Corte')
    expect(screen.queryByText('Valor oculto ao cliente')).toBeNull()
  })

  it('sem permissão monetária o valor vira traço', async () => {
    monetary = false
    vi.mocked(listBenefits).mockResolvedValue(page([benefit({ name: 'Corte' })]))
    render()
    await screen.findByText('Corte')
    expect(screen.queryByText(/50,00/)).toBeNull()
  })

  it('busca chama listBenefits com search', async () => {
    vi.mocked(listBenefits).mockResolvedValue(page([benefit({})]))
    render()
    await screen.findByText('Brinde')
    await userEvent.type(screen.getByPlaceholderText('Buscar benefício por nome...'), 'corte')
    await waitFor(() =>
      expect(listBenefits).toHaveBeenCalledWith(
        expect.objectContaining({ establishment: 'p1', search: 'corte' }),
      ),
    )
  })

  it('403 mostra o bloco sem permissão', async () => {
    vi.mocked(listBenefits).mockRejectedValue(new ApiError({ message: 'Forbidden', status: 403 }))
    render()
    expect(await screen.findByText('Sem permissão para ver este bloco.')).toBeTruthy()
  })

  it('vazio mostra mensagem', async () => {
    vi.mocked(listBenefits).mockResolvedValue(page([]))
    render()
    expect(await screen.findByText('Nenhum benefício encontrado.')).toBeTruthy()
  })
})
