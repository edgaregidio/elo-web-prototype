import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Hoje } from './Hoje'
import { listVouchers } from '../../features/vouchers/api/vouchers-api'
import { PARTNER_TODAY_QUERY_KEY } from '../../features/partner/query-keys'
import { todayBounds } from '../../features/partner/today/day-bounds'
import { ApiError } from '../../lib/api/api-error'

vi.mock('../../features/vouchers/api/vouchers-api', () => ({ listVouchers: vi.fn() }))

const row = (n: number) => ({
  id: `v${n}`,
  status: 'CONSUMED',
  benefit: { id: 'b', name: `Brinde ${n}` },
  beneficiary: { id: 'c', name: `Casal ${n}` },
  valueSnapshotCents: 1000,
  consumedAt: '2026-10-28T15:07:00.000Z',
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Hoje />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

describe('Hoje', () => {
  beforeEach(() => vi.mocked(listVouchers).mockReset())

  it('pede ao servidor os consumos do dia em São Paulo, ordenados, paginados — sem filtrar no cliente', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [row(1), row(2)],
      total: 2,
      limit: 20,
      offset: 0,
    } as never)
    renderPage()
    expect(await screen.findByText('Brinde 1')).toBeInTheDocument()
    const params = vi.mocked(listVouchers).mock.calls[0][0]
    const { from, to } = todayBounds()
    expect(params).toMatchObject({
      status: 'CONSUMED',
      consumedFrom: from,
      consumedTo: to,
      sort: '-consumedAt',
      limit: 20,
      offset: 0,
    })
    // O que o servidor devolve é o que aparece (nenhum filtro de dia no cliente).
    expect(screen.getAllByText('12:07')).toHaveLength(2)
  })

  it('paginação real: a página 2 pede offset', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [row(1)],
      total: 45,
      limit: 20,
      offset: 0,
    } as never)
    renderPage()
    await screen.findByText('Brinde 1')
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    await waitFor(() =>
      expect(vi.mocked(listVouchers).mock.calls.at(-1)?.[0]).toMatchObject({ offset: 20 }),
    )
  })

  it('vazio mostra "Nenhum check-in hoje"', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
    } as never)
    renderPage()
    expect(await screen.findByText('Nenhum check-in hoje')).toBeInTheDocument()
  })

  it('erro mostra mensagem do dicionário e "Tentar novamente" refaz a consulta', async () => {
    vi.mocked(listVouchers).mockRejectedValueOnce(
      new ApiError({
        status: 500,
        op: 'voucher.list',
        userMessage: 'Algo deu errado no servidor.',
        technicalMessage: 'HTTP raw',
      }),
    )
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado no servidor.')
    expect(screen.queryByText(/HTTP raw/)).not.toBeInTheDocument()
    vi.mocked(listVouchers).mockResolvedValue({
      items: [row(1)],
      total: 1,
      limit: 20,
      offset: 0,
    } as never)
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('Brinde 1')).toBeInTheDocument()
  })

  it('invalidar a chave da baixa refaz a lista, sem recarregar a página', async () => {
    vi.mocked(listVouchers).mockResolvedValueOnce({
      items: [row(1)],
      total: 1,
      limit: 20,
      offset: 0,
    } as never)
    const client = renderPage()
    await screen.findByText('Brinde 1')
    vi.mocked(listVouchers).mockResolvedValue({
      items: [row(2), row(1)],
      total: 2,
      limit: 20,
      offset: 0,
    } as never)
    await client.invalidateQueries({ queryKey: PARTNER_TODAY_QUERY_KEY })
    expect(await screen.findByText('Brinde 2')).toBeInTheDocument()
    expect(listVouchers).toHaveBeenCalledTimes(2)
  })
})
