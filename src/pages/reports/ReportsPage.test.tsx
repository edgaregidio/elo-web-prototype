import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, type Location } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocationProbe } from '../../test/location-probe'
import { ReportsPage } from './ReportsPage'
import {
  getAging,
  getByBenefit,
  getDashboardSeries,
  getPayouts,
  getRanking,
  getUsage,
} from '../../features/reports/api/reports-api'
import { getDashboardSummary } from '../../features/dashboard/api/get-dashboard-summary'
import { listEstablishments } from '../../features/establishments/api/establishments-api'
import { CSV_BOM, toCsv } from '../../features/reports/report-columns'
import { downloadBlob } from '../../lib/download'

let flags: string[] = []
let monetary = true
const ctxState = {
  mode: 'choice' as 'choice' | 'fixed' | 'all-allowed',
  companyId: null as string | null,
  unitIds: [] as string[],
}

vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({
    user: {
      id: 'u1',
      establishmentId: null,
      permissions: flags,
      memberships: [
        {
          company: { id: 'c2', name: 'OUTRA' },
          allUnits: false,
          units: [{ id: 'u-outra', name: 'SALA DE OUTRA EMPRESA' }],
        },
      ],
    },
    isCentral: true,
    canViewMonetaryTotals: monetary,
    can: (r: unknown) => {
      if (typeof r === 'string') return flags.includes(r)
      if (r && typeof r === 'object' && 'any' in r)
        return (r as { any: string[] }).any.some((f) => flags.includes(f))
      if (r && typeof r === 'object' && 'all' in r)
        return (r as { all: string[] }).all.every((f) => flags.includes(f))
      return false
    },
  }),
}))

vi.mock('../../features/context/use-work-context', () => ({
  useWorkContext: () => ({
    ...ctxState,
    companies: [{ id: 'c1', name: 'PORTO ALTO' }],
    units: [{ id: 'u1', name: 'GRAMADO - DIA' }],
    companyExplicit: true,
  }),
}))

vi.mock('../../features/reports/api/reports-api', () => ({
  getDashboardSeries: vi.fn(),
  getUsage: vi.fn(),
  getPayouts: vi.fn(),
  getRanking: vi.fn(),
  getByBenefit: vi.fn(),
  getAging: vi.fn(),
}))
vi.mock('../../features/dashboard/api/get-dashboard-summary', () => ({
  getDashboardSummary: vi.fn(),
}))
vi.mock('../../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 })),
  getEstablishment: vi.fn(),
}))
vi.mock('../../lib/download', () => ({ downloadBlob: vi.fn() }))

const RANGE = { from: '2026-07', to: '2026-09' }
let location: Location

function renderPage(url = '/relatorios') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <ReportsPage />
        <LocationProbe
          onLocation={(l) => {
            location = l
          }}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function blobText(): Promise<string> {
  await waitFor(() => expect(downloadBlob).toHaveBeenCalled())
  const blob = vi.mocked(downloadBlob).mock.calls[0][0] as Blob
  return new Promise((resolve) => {
    const reader = new FileReader()
    // `readAsText` engole o BOM; o teste precisa vê-lo.
    reader.onload = () =>
      resolve(new TextDecoder('utf-8', { ignoreBOM: true }).decode(reader.result as ArrayBuffer))
    reader.readAsArrayBuffer(blob)
  })
}

beforeEach(() => {
  flags = ['canViewMonthlyHistory']
  monetary = true
  Object.assign(ctxState, { mode: 'choice', companyId: null, unitIds: [] })
  vi.mocked(getDashboardSeries).mockResolvedValue([
    {
      period: '2026-07',
      issued: 10,
      consumed: 4,
      expired: 1,
      cancelled: 0,
      consumedValueCents: 4000,
      quantitativeCount: 1,
    },
    {
      period: '2026-08',
      issued: 20,
      consumed: 8,
      expired: 2,
      cancelled: 0,
      consumedValueCents: 8000,
      quantitativeCount: 0,
    },
  ])
  vi.mocked(getDashboardSummary).mockResolvedValue({
    range: RANGE,
    establishments: [
      {
        establishment: { id: 'e1', name: 'Bar do Lago' },
        active: true,
        issuedCount: 0,
        consumedCount: 0,
        expiredCount: 0,
        usageRate: null,
        exceptionRate: null,
        lastConsumptionAt: null,
        statements: [],
      },
    ],
  })
  vi.mocked(getPayouts).mockResolvedValue({
    range: RANGE,
    rows: [
      { groupKey: 'e1', totalDueCents: 150000 },
      { groupKey: 'e9', totalDueCents: 50000 },
    ],
    // ≠ soma das linhas, de propósito: o Total exibido tem de ser o da API.
    totals: { totalDueCents: 999999 },
  })
  vi.mocked(getRanking).mockResolvedValue({
    range: RANGE,
    rows: [{ establishment: 'e1', count: 7, value: 7000 }],
    totals: { count: 7, value: 7000 },
  })
  vi.mocked(getUsage).mockResolvedValue({
    range: RANGE,
    rows: [{ groupKey: '2026-07', usageRate: 0.5, medianDaysToUse: 3, p90DaysToUse: 10 }],
    totals: { usageRate: 0.5, medianDaysToUse: 3, p90DaysToUse: 10 },
  })
  vi.mocked(getByBenefit).mockResolvedValue({
    range: RANGE,
    rows: [
      { benefitId: 'b1', benefitName: 'Jantar', issued: 5, consumed: 2, quantitativeCount: 0 },
    ],
    totals: { issued: 5, consumed: 2, quantitativeCount: 0 },
  })
  vi.mocked(getAging).mockResolvedValue({
    rows: [
      { bucket: '0-30', count: 2, totalDueCents: 1000 },
      { bucket: '31-60', count: 0, totalDueCents: 0 },
      { bucket: '60+', count: 1, totalDueCents: 500 },
    ],
    totals: { count: 3, totalDueCents: 1500 },
  })
})

afterEach(() => vi.clearAllMocks())

describe('ReportsPage (PP-106)', () => {
  it('mostra as seis abas', () => {
    renderPage()
    const tabs = within(screen.getByRole('tablist'))
      .getAllByRole('tab')
      .map((t) => t.textContent)
    expect(tabs).toEqual([
      'Visão geral',
      'Uso',
      'Repasse',
      'Ranking',
      'Por tipo de brinde',
      'Pendências financeiras',
    ])
  })

  it('?parceiro= sem permissão de escolher parceiro é ignorado (o filtro não ficaria escondido e ativo)', async () => {
    // Só canViewMonthlyHistory: o seletor de parceiro não aparece.
    renderPage(`/relatorios?de=${RANGE.from}&ate=${RANGE.to}&parceiro=e1`)
    await waitFor(() => expect(getDashboardSeries).toHaveBeenCalled())
    for (const [params] of vi.mocked(getDashboardSeries).mock.calls) {
      expect(params?.establishment).toBeUndefined()
    }
  })

  it('Visão geral: período, empresa e salas vão à série; Total é a soma dos pontos', async () => {
    flags = ['canViewMonthlyHistory', 'canReviewStatements', 'canViewDetailedStatement']
    Object.assign(ctxState, { companyId: 'c1', unitIds: ['u1'] })
    renderPage(`/relatorios?de=${RANGE.from}&ate=${RANGE.to}&parceiro=e1`)
    await waitFor(() =>
      expect(getDashboardSeries).toHaveBeenCalledWith({
        ...RANGE,
        establishment: 'e1',
        company: 'c1',
        salesUnit: ['u1'],
      }),
    )
    const table = await screen.findByRole('table')
    const total = within(table).getAllByRole('row').at(-1) as HTMLElement
    expect(
      within(total)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Total', '30', '12', '1', '3', 'R$ 120,00'])
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('Emitidos: total 30'),
    )
  })

  it('Visão geral sem o valor (PP-773/PP-829): sem coluna "Valor consumido" e nenhum R$', async () => {
    vi.mocked(getDashboardSeries).mockResolvedValue([
      {
        period: '2026-07',
        issued: 10,
        consumed: 4,
        expired: 1,
        cancelled: 0,
        quantitativeCount: 1,
      },
      {
        period: '2026-08',
        issued: 20,
        consumed: 8,
        expired: 2,
        cancelled: 0,
        quantitativeCount: 0,
      },
    ])
    renderPage(`/relatorios?de=${RANGE.from}&ate=${RANGE.to}`)
    const table = await screen.findByRole('table')
    expect(within(table).queryByRole('columnheader', { name: 'Valor consumido' })).toBeNull()
    expect(table).not.toHaveTextContent(/R\$/)
    const total = within(table).getAllByRole('row').at(-1) as HTMLElement
    expect(
      within(total)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Total', '30', '12', '1', '3'])
  })

  it('Visão geral, central sem canViewDetailedStatement e API anterior com o valor: nenhum R$ (PP-829)', async () => {
    flags = ['canViewMonthlyHistory', 'canReviewStatements']
    renderPage(`/relatorios?de=${RANGE.from}&ate=${RANGE.to}`)
    const table = await screen.findByRole('table')
    expect(within(table).queryByRole('columnheader', { name: 'Valor consumido' })).toBeNull()
    expect(table).not.toHaveTextContent(/R\$/)
  })

  it('"Cortesia" em toda a web (decisão do dono, 31/10): a coluna é "Cortesias", não "Quantitativos"', async () => {
    renderPage(`/relatorios?de=${RANGE.from}&ate=${RANGE.to}`)
    const table = await screen.findByRole('table')
    expect(within(table).getByRole('columnheader', { name: 'Cortesias' })).toBeInTheDocument()
    expect(within(table).queryByRole('columnheader', { name: 'Quantitativos' })).toBeNull()
  })

  it('Por tipo de brinde: a coluna é "Cortesias"', async () => {
    renderPage(`/relatorios?de=${RANGE.from}&ate=${RANGE.to}&aba=por-brinde`)
    const table = await screen.findByRole('table')
    expect(within(table).getByRole('columnheader', { name: 'Cortesias' })).toBeInTheDocument()
  })

  it('vínculo único: a série vai sem company (senão o valor consumido viria null)', async () => {
    Object.assign(ctxState, { mode: 'fixed', companyId: 'c1' })
    renderPage(`/relatorios?de=${RANGE.from}&ate=${RANGE.to}`)
    await waitFor(() => expect(getDashboardSeries).toHaveBeenCalledWith(RANGE))
  })

  it('trocar o período muda a URL e refaz a consulta', async () => {
    renderPage(`/relatorios?de=${RANGE.from}&ate=${RANGE.to}`)
    await waitFor(() => expect(getDashboardSeries).toHaveBeenCalledTimes(1))
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-01' } })
    await waitFor(() => expect(location.search).toContain('de=2026-01'))
    await waitFor(() =>
      expect(getDashboardSeries).toHaveBeenLastCalledWith({ from: '2026-01', to: RANGE.to }),
    )
  })

  it('clicar numa aba a grava em ?aba=', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('tab', { name: 'Ranking' }))
    expect(location.search).toContain('aba=ranking')
    await waitFor(() => expect(getRanking).toHaveBeenCalled())
  })

  describe('Repasse', () => {
    it('structureFiltered (PP-752): por parceiro avisa que é só o consumo dos vouchers visíveis, sem exceções', async () => {
      vi.mocked(getPayouts).mockResolvedValueOnce({
        range: RANGE,
        rows: [{ groupKey: 'e1', totalDueCents: 150000 }],
        totals: { totalDueCents: 150000 },
        structureFiltered: true,
      })
      renderPage(`/relatorios?aba=repasse&de=${RANGE.from}&ate=${RANGE.to}`)
      expect(
        await screen.findByText(/só o consumo dos vouchers que você vê, sem as exceções/),
      ).toBeInTheDocument()
    })

    it('sem structureFiltered: por parceiro é o extrato e não leva aviso de recorte', async () => {
      renderPage(`/relatorios?aba=repasse&de=${RANGE.from}&ate=${RANGE.to}`)
      expect(await screen.findByText('Bar do Lago', { selector: 'td' })).toBeInTheDocument()
      expect(screen.queryByText(/sem as exceções/)).not.toBeInTheDocument()
    })

    it('Total vem do totals da API, não da soma; nome pelo summary; sem nome não inventa', async () => {
      renderPage(`/relatorios?aba=repasse&de=${RANGE.from}&ate=${RANGE.to}`)
      await waitFor(() =>
        expect(getPayouts).toHaveBeenCalledWith({
          ...RANGE,
          establishment: undefined,
          groupBy: 'establishment',
        }),
      )
      expect(await screen.findByText('Bar do Lago', { selector: 'td' })).toBeInTheDocument()
      expect(
        screen.getByText('Parceiro não identificado (e9)', { selector: 'td' }),
      ).toBeInTheDocument()
      const table = screen.getByRole('table')
      const total = within(table).getAllByRole('row').at(-1) as HTMLElement
      expect(total).toHaveTextContent('R$ 9.999,99')
    })

    it('com empresa no recorte: padrão por empresa; "por parceiro" segue escolhível, sem a estrutura (nunca o 400)', async () => {
      const user = userEvent.setup()
      Object.assign(ctxState, { companyId: 'c1', unitIds: ['u1'] })
      renderPage(`/relatorios?aba=repasse&de=${RANGE.from}&ate=${RANGE.to}`)
      await waitFor(() =>
        expect(getPayouts).toHaveBeenCalledWith(
          expect.objectContaining({ groupBy: 'company', company: 'c1', salesUnit: ['u1'] }),
        ),
      )
      await user.click(screen.getByRole('button', { name: 'Parceiro' }))
      expect(location.search).toContain('agrupar=parceiro')
      await waitFor(() =>
        expect(getPayouts).toHaveBeenLastCalledWith({
          ...RANGE,
          establishment: undefined,
          groupBy: 'establishment',
        }),
      )
      for (const [params] of vi.mocked(getPayouts).mock.calls) {
        if (params?.groupBy === 'establishment') {
          expect(params.company).toBeUndefined()
          expect(params.salesUnit).toBeUndefined()
        }
      }
      expect(screen.getByText(/a empresa e a sala do cabeçalho não se aplicam/)).toBeInTheDocument()
    })

    it('vínculo único: a empresa não vai (o token já recorta); por parceiro', async () => {
      Object.assign(ctxState, { mode: 'fixed', companyId: 'c1' })
      renderPage(`/relatorios?aba=repasse&de=${RANGE.from}&ate=${RANGE.to}`)
      await waitFor(() =>
        expect(getPayouts).toHaveBeenCalledWith({
          ...RANGE,
          establishment: undefined,
          groupBy: 'establishment',
        }),
      )
    })

    it('sem o campo R$ na resposta: nenhuma coluna R$ e o CSV também não a tem', async () => {
      const user = userEvent.setup()
      monetary = false
      vi.mocked(getPayouts).mockResolvedValue({
        range: RANGE,
        rows: [{ groupKey: 'e1' }],
        totals: {},
      })
      renderPage(`/relatorios?aba=repasse&de=${RANGE.from}&ate=${RANGE.to}`)
      const table = await screen.findByRole('table')
      expect(within(table).queryByRole('columnheader', { name: 'Repasse' })).not.toBeInTheDocument()
      expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /exportar csv/i }))
      const csv = await blobText()
      expect(csv).toBe(`${CSV_BOM}Parceiro\r\nBar do Lago`)
      expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe('relatorio-repasse-2026-07_2026-09.csv')
    })

    it('CSV = exatamente as linhas e colunas da tabela, com o Total', async () => {
      const user = userEvent.setup()
      renderPage(`/relatorios?aba=repasse&de=${RANGE.from}&ate=${RANGE.to}`)
      await screen.findByText('Bar do Lago', { selector: 'td' })
      await user.click(screen.getByRole('button', { name: /exportar csv/i }))
      const csv = await blobText()
      const expected = toCsv(
        [
          {
            key: 'label',
            header: 'Parceiro',
            kind: 'text',
            value: (r: { label: string }) => r.label,
          },
          {
            key: 'v',
            header: 'Repasse',
            kind: 'brl',
            value: (r: { v: number }) => r.v,
          },
        ] as never,
        [
          { label: 'Bar do Lago', v: 150000 },
          { label: 'Parceiro não identificado (e9)', v: 50000 },
        ] as never,
        { label: 'Total', v: 999999 } as never,
      )
      expect(csv).toBe(expected)
      // E a tabela mostra as mesmas células.
      const cells = within(screen.getByRole('table'))
        .getAllByRole('row')
        .slice(1)
        .map((r) =>
          within(r)
            .getAllByRole('cell')
            .map((c) => c.textContent?.replace('R$ ', '')),
        )
      expect(csv.slice(CSV_BOM.length).split('\r\n').slice(1)).toEqual(
        cells.map((c) => c.join(';')),
      )
    })
  })

  it('Uso nunca manda empresa, sala nem parceiro', async () => {
    // Com o seletor de parceiro visível: é a regra da aba que corta o parceiro.
    flags = ['canViewMonthlyHistory', 'canReviewStatements']
    Object.assign(ctxState, { companyId: 'c1', unitIds: ['u1'] })
    renderPage(`/relatorios?aba=uso&de=${RANGE.from}&ate=${RANGE.to}&parceiro=e1`)
    await waitFor(() => expect(getUsage).toHaveBeenCalledWith({ ...RANGE, groupBy: 'period' }))
    expect(screen.getByText(/não se recorta por empresa, sala nem parceiro/)).toBeInTheDocument()
    expect(await screen.findAllByText('50,0%', { selector: 'td' })).toHaveLength(2)
  })

  it('Ranking: top 20, linha abre o parceiro quando há permissão', async () => {
    const user = userEvent.setup()
    flags = ['canViewMonthlyHistory', 'canManageMasterData']
    renderPage(`/relatorios?aba=ranking&de=${RANGE.from}&ate=${RANGE.to}`)
    await waitFor(() =>
      expect(getRanking).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 20, orderBy: 'count' }),
      ),
    )
    await user.click(await screen.findByText('Bar do Lago', { selector: 'td' }))
    expect(location.pathname).toBe('/parceiros/e1')
  })

  it('Ranking por valor: sem o campo na resposta, avisa que a ordem é por um valor oculto', async () => {
    vi.mocked(getRanking).mockResolvedValue({
      range: RANGE,
      rows: [{ establishment: 'e1', count: 7 }],
      totals: { count: 7 },
    })
    renderPage(`/relatorios?aba=ranking&ordem=valor&de=${RANGE.from}&ate=${RANGE.to}`)
    await waitFor(() =>
      expect(getRanking).toHaveBeenCalledWith(expect.objectContaining({ orderBy: 'value' })),
    )
    expect(
      await screen.findByText('Ordenado por valor consumido, que o seu acesso não exibe.'),
    ).toBeInTheDocument()
  })

  it('Uso por sala: nomes das salas do vínculo, de qualquer empresa', async () => {
    vi.mocked(getUsage).mockResolvedValue({
      range: RANGE,
      rows: [{ groupKey: 'u-outra', usageRate: 0.25, medianDaysToUse: 1, p90DaysToUse: 2 }],
      totals: { usageRate: 0.25, medianDaysToUse: 1, p90DaysToUse: 2 },
    })
    renderPage(`/relatorios?aba=uso&agrupar=sala&de=${RANGE.from}&ate=${RANGE.to}`)
    expect(await screen.findByText('SALA DE OUTRA EMPRESA', { selector: 'td' })).toBeInTheDocument()
  })

  it('Uso por sala: o grupo "none" da API é "Sem sala (PJ)", não um id', async () => {
    vi.mocked(getUsage).mockResolvedValue({
      range: RANGE,
      rows: [{ groupKey: 'none', usageRate: 0.5, medianDaysToUse: 1, p90DaysToUse: 2 }],
      totals: { usageRate: 0.5, medianDaysToUse: 1, p90DaysToUse: 2 },
    })
    renderPage(`/relatorios?aba=uso&agrupar=sala&de=${RANGE.from}&ate=${RANGE.to}`)
    expect(await screen.findByText('Sem sala (PJ)', { selector: 'td' })).toBeInTheDocument()
  })

  it('Pendências com structureFiltered (PP-752): avisa que o valor é só o consumo visível, sem exceções', async () => {
    vi.mocked(getAging).mockResolvedValueOnce({
      rows: [
        { bucket: '0-30', count: 1, totalDueCents: 500 },
        { bucket: '31-60', count: 0, totalDueCents: 0 },
        { bucket: '60+', count: 0, totalDueCents: 0 },
      ],
      totals: { count: 1, totalDueCents: 500 },
      structureFiltered: true,
    })
    renderPage(`/relatorios?aba=pendencias`)
    expect(
      await screen.findByText(/só o consumo dos vouchers que você vê, sem as exceções/),
    ).toBeInTheDocument()
  })

  it('Pendências vazia com structureFiltered: o aviso aparece também no vazio', async () => {
    vi.mocked(getAging).mockResolvedValueOnce({
      rows: [
        { bucket: '0-30', count: 0 },
        { bucket: '31-60', count: 0 },
        { bucket: '60+', count: 0 },
      ],
      totals: { count: 0 },
      structureFiltered: true,
    })
    renderPage(`/relatorios?aba=pendencias`)
    expect(
      await screen.findByText(/só o consumo dos vouchers que você vê, sem as exceções/),
    ).toBeInTheDocument()
  })

  it('Pendências: a nota explica as faixas pelo fechamento do extrato (closedAt), como a API conta', async () => {
    renderPage(`/relatorios?aba=pendencias`)
    expect(await screen.findByText(/dias desde o fechamento/)).toBeInTheDocument()
    expect(screen.getByText(/só extratos fechados e ainda não pagos/)).toBeInTheDocument()
    expect(screen.queryByText(/mudança de status/)).not.toBeInTheDocument()
  })

  it('Uso: sem rosca "usados × não usados" (a taxa não é de coorte e passa de 100%); a nota define a taxa', async () => {
    vi.mocked(getUsage).mockResolvedValueOnce({
      range: RANGE,
      rows: [{ groupKey: '2026-07', usageRate: 1.3, medianDaysToUse: 3, p90DaysToUse: 10 }],
      totals: { usageRate: 1.3, medianDaysToUse: 3, p90DaysToUse: 10 },
    })
    renderPage(`/relatorios?aba=uso&de=${RANGE.from}&ate=${RANGE.to}`)
    expect(await screen.findByText(/passa de 100% quando entram consumos/)).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: /Taxa de uso por mês/ })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Uso no intervalo/ })).not.toBeInTheDocument()
  })

  it('Pendências: só o parceiro vai à rota; Total do totals', async () => {
    flags = ['canViewMonthlyHistory', 'canReviewStatements']
    Object.assign(ctxState, { companyId: 'c1' })
    renderPage(`/relatorios?aba=pendencias&parceiro=e1`)
    await waitFor(() => expect(getAging).toHaveBeenCalledWith({ establishment: 'e1' }))
    const total = within(await screen.findByRole('table'))
      .getAllByRole('row')
      .at(-1) as HTMLElement
    expect(
      within(total)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Total', '3', 'R$ 15,00'])
  })

  it('Por tipo de brinde: Total do totals', async () => {
    renderPage(`/relatorios?aba=por-brinde&de=${RANGE.from}&ate=${RANGE.to}`)
    await waitFor(() => expect(getByBenefit).toHaveBeenCalledWith(RANGE))
    expect(await screen.findByText('Jantar', { selector: 'td' })).toBeInTheDocument()
    // AC3: a aba também tem gráfico (com resumo acessível), não só a tabela.
    expect(
      screen.getByRole('img', { name: /Vouchers emitidos por tipo de brinde/ }),
    ).toBeInTheDocument()
  })

  it('vazio: "Sem dados no período"; erro: "Tentar de novo"', async () => {
    vi.mocked(getDashboardSeries).mockResolvedValueOnce([])
    const { unmount } = renderPage()
    expect(await screen.findByText('Sem dados no período')).toBeInTheDocument()
    unmount()
    vi.mocked(getDashboardSeries).mockRejectedValueOnce(new Error('x'))
    renderPage()
    expect(await screen.findByRole('button', { name: /tentar de novo/i })).toBeInTheDocument()
  })

  it('picker de parceiro só com a flag de GET /establishments (AC5: sem 403)', async () => {
    flags = ['canViewMonthlyHistory']
    renderPage()
    await waitFor(() => expect(getDashboardSeries).toHaveBeenCalled())
    expect(screen.queryByText('Parceiro', { selector: 'label' })).not.toBeInTheDocument()
    expect(listEstablishments).not.toHaveBeenCalled()
  })
})
