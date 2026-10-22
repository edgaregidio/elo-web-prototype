import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { PartnerBenefitsTab } from './PartnerBenefitsTab'
import { ApiError } from '../../../lib/api/api-error'
import { listBenefits } from '../../benefits/api/benefits-api'
import type { Benefit } from '../../benefits/types/benefit.types'
import { useListPreferences } from '../../../hooks/use-list-preferences'

vi.mock('../../benefits/api/benefits-api', () => ({ listBenefits: vi.fn() }))

// Mesma razão dos `pages/*.test.tsx` (PP-469, Task 8): mocka o hook inteiro
// (default 'table') pra ter um ponto único de onde forçar 'cards'.
vi.mock('../../../hooks/use-list-preferences', () => ({
  useListPreferences: vi.fn(() => ({
    columnOrder: undefined,
    hiddenColumns: [],
    viewMode: 'table',
    setPreference: vi.fn(),
    resetToDefault: vi.fn(),
    isLoading: false,
  })),
}))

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

  it('valor nulo mostra Referência quantitativa, nunca R$; validade ausente é traço', async () => {
    vi.mocked(listBenefits).mockResolvedValue(
      page([benefit({ name: 'Ref', valueTierCents: null, defaultValidityDays: null })]),
    )
    render()
    expect(await screen.findByText('Referência quantitativa')).toBeTruthy()
    expect(screen.queryByText(/R\$/)).toBeNull()
    expect(screen.getByText('—')).toBeTruthy()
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

  // PP-469 (Task 9): `name` é `cardRole: 'title'`; `value`/`validity` ficam
  // sem tag (secundárias) — lista de 3 colunas sem coluna de ações própria.
  describe('modo cards (PP-469)', () => {
    afterEach(() => {
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'table',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
    })

    it('cartão mostra o nome do benefício como título', async () => {
      // `mockReturnValue` persistente (não `Once`): o `DataTable` re-renderiza
      // conforme a consulta sai de pending, e uma 2ª chamada a
      // `useListPreferences` cairia no mock padrão 'table' do topo do arquivo.
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'cards',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
      vi.mocked(listBenefits).mockResolvedValue(
        page([benefit({ name: 'Corte', valueTierCents: 5000, defaultValidityDays: 30 })]),
      )
      render()
      expect(await screen.findByText('Corte')).toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.getByText(/50,00/)).toBeInTheDocument()
      expect(screen.getByText('30 dias')).toBeInTheDocument()
    })
  })

  // PP-470 (Task 6): "Validade padrão" é a secundária desta lista de 3
  // colunas (nome/valor já bastam pra triagem) e some primeiro em telas
  // estreitas.
  describe('priority responsiva (PP-470)', () => {
    it('coluna "Validade padrão" tem priority low (some até md, só aparece em lg+)', async () => {
      vi.mocked(listBenefits).mockResolvedValue(page([benefit({ name: 'Corte' })]))
      render()
      await screen.findByText('Corte')
      expect(screen.getByRole('columnheader', { name: 'Validade padrão' })).toHaveClass(
        'hidden',
        'lg:table-cell',
      )
    })
  })
})
