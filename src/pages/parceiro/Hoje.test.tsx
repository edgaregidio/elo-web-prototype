import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Hoje } from './Hoje'
import { listVouchers } from '../../features/vouchers/api/vouchers-api'
import { PARTNER_TODAY_QUERY_KEY } from '../../features/partner/query-keys'
import { todayBounds } from '../../features/partner/today/day-bounds'
import { ApiError } from '../../lib/api/api-error'

const perm = vi.hoisted(() => ({ totals: false }))
vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: (p: string) => p === 'canViewMonthlyHistory' && perm.totals }),
}))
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
  beforeEach(() => {
    vi.mocked(listVouchers).mockReset()
    perm.totals = false
  })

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

  describe('soma do dia (PP-538)', () => {
    const page = (totals?: object) =>
      ({ items: [row(1), row(2)], total: 2, limit: 20, offset: 0, totals }) as never

    it('pede withTotals ao servidor', async () => {
      vi.mocked(listVouchers).mockResolvedValue(page({ count: 2, quantitativeCount: 0 }))
      renderPage()
      await screen.findByText('Brinde 1')
      expect(vi.mocked(listVouchers).mock.calls[0][0]).toMatchObject({ withTotals: true })
    })

    it('sem a permissão só a contagem: nenhum valor somado, mesmo que a API o envie', async () => {
      vi.mocked(listVouchers).mockResolvedValue(
        page({ count: 7, sumCents: 987600, quantitativeCount: 0 }),
      )
      renderPage()
      expect(await screen.findByText(/7 check-ins/)).toBeInTheDocument()
      expect(screen.queryByText(/Total do dia/)).not.toBeInTheDocument()
      expect(screen.queryByText(/9\.876/)).not.toBeInTheDocument()
    })

    it('com a permissão e o valor na resposta mostra o total que a API mandou (não a soma das linhas)', async () => {
      perm.totals = true
      vi.mocked(listVouchers).mockResolvedValue(
        page({ count: 7, sumCents: 987600, quantitativeCount: 0 }),
      )
      renderPage()
      expect(await screen.findByText(/Total do dia R\$\s*9\.876,00/)).toBeInTheDocument()
    })

    it('com a permissão mas sem sumCents na resposta não mostra R$ 0,00 nem NaN', async () => {
      perm.totals = true
      vi.mocked(listVouchers).mockResolvedValue(page({ count: 2, quantitativeCount: 0 }))
      renderPage()
      expect(await screen.findByText(/2 check-ins/)).toBeInTheDocument()
      expect(screen.queryByText(/Total do dia/)).not.toBeInTheDocument()
      expect(screen.queryByText(/R\$\s*0,00/)).not.toBeInTheDocument()
      expect(screen.queryByText(/NaN/)).not.toBeInTheDocument()
    })

    it('a soma é refeita após a baixa (invalidação)', async () => {
      perm.totals = true
      vi.mocked(listVouchers).mockResolvedValueOnce(
        page({ count: 2, sumCents: 2000, quantitativeCount: 0 }),
      )
      const client = renderPage()
      await screen.findByText(/Total do dia R\$\s*20,00/)
      vi.mocked(listVouchers).mockResolvedValue(
        page({ count: 3, sumCents: 3000, quantitativeCount: 0 }),
      )
      await client.invalidateQueries({ queryKey: PARTNER_TODAY_QUERY_KEY })
      expect(await screen.findByText(/Total do dia R\$\s*30,00/)).toBeInTheDocument()
    })
  })

  it('página além da última (a lista encolheu): volta à última que existe, sem dizer que não há check-ins', async () => {
    vi.mocked(listVouchers)
      .mockResolvedValueOnce({ items: [row(1)], total: 45, limit: 20, offset: 0 } as never)
      .mockResolvedValueOnce({ items: [], total: 15, limit: 20, offset: 20 } as never)
      .mockResolvedValue({ items: [row(1)], total: 15, limit: 20, offset: 0 } as never)
    renderPage()
    await screen.findByText('Brinde 1')
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    await waitFor(() =>
      expect(vi.mocked(listVouchers).mock.calls.at(-1)?.[0]).toMatchObject({ offset: 0 }),
    )
    expect(await screen.findByText('Brinde 1')).toBeInTheDocument()
    expect(screen.queryByText('Nenhum check-in hoje')).not.toBeInTheDocument()
  })

  it('aba aberta na virada do dia: passa a pedir os limites do dia novo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      vi.setSystemTime(new Date('2026-10-30T02:59:00.000Z')) // 23:59 de 29/10 em São Paulo
      vi.mocked(listVouchers).mockResolvedValue({
        items: [row(1)],
        total: 1,
        limit: 20,
        offset: 0,
      } as never)
      renderPage()
      await screen.findByText('Brinde 1')
      const before = todayBounds(new Date('2026-10-30T02:59:00.000Z'))
      const after = todayBounds(new Date('2026-10-30T03:01:00.000Z'))
      expect(after.from).not.toBe(before.from)
      expect(vi.mocked(listVouchers).mock.calls[0]?.[0]).toMatchObject({
        consumedFrom: before.from,
        consumedTo: before.to,
      })
      await act(async () => {
        vi.advanceTimersByTime(120_000)
      })
      await waitFor(() =>
        expect(vi.mocked(listVouchers).mock.calls.at(-1)?.[0]).toMatchObject({
          consumedFrom: after.from,
          consumedTo: after.to,
        }),
      )
    } finally {
      vi.useRealTimers()
    }
  })
})
