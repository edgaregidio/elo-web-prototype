import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { DetailedStatement } from './DetailedStatement'
import { RequirePermission } from '../routes'
import { downloadVoucherExport, listVouchers } from '../features/vouchers/api/vouchers-api'
import type { ListVouchersResult } from '../features/vouchers/api/vouchers-api'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { ApiError } from '../lib/api/api-error'

/**
 * Mesma conta de `DetailedStatement.tsx` (não exportada de lá: um page file só
 * pode exportar componente, senão o Fast Refresh do projeto reclama). Ver o
 * comentário ao lado da função na tela sobre por que ela está duplicada em vez
 * de vir de `features/statements/monthly-closing.ts`.
 */
function previousMonth(reference = new Date()): string {
  const year = reference.getFullYear()
  const month = reference.getMonth()
  const target = month === 0 ? new Date(year - 1, 11, 1) : new Date(year, month - 1, 1)
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`
}

vi.mock('../features/vouchers/api/vouchers-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/vouchers/api/vouchers-api')>()
  return {
    ...actual,
    listVouchers: vi.fn(),
    downloadVoucherExport: vi.fn(() => Promise.resolve()),
  }
})

vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 })),
  getEstablishment: vi.fn(() =>
    Promise.resolve({ id: 'est-1', name: 'LAGOA DO PARAISO', city: 'Jijoca' }),
  ),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const mockListVouchers = vi.mocked(listVouchers)
const mockDownloadExport = vi.mocked(downloadVoucherExport)

/**
 * O usuário que o contrato autoriza: a tela inteira só existe para quem
 * detém `canViewDetailedStatement` (spec, "A consulta é restrita aos perfis
 * Administrativo e Financeiro").
 */
const COM_FLAG = paganaUser({ permissions: ['canViewDetailedStatement'] })
const SEM_FLAG = paganaUser({ permissions: ['canReadQrCodeAndCode'] })

function voucher(overrides: Partial<Voucher> & Pick<Voucher, 'id' | 'code'>): Voucher {
  return {
    status: 'CONSUMED',
    valueSnapshotCents: 15000,
    issuedAt: '2026-03-01T12:00:00.000Z',
    expiresAt: '2026-04-01T12:00:00.000Z',
    consumedAt: '2026-03-10T15:00:00.000Z',
    beneficiary: { id: 'ben-1', name: 'Maria e João' },
    establishment: { id: 'est-1', name: 'LAGOA DO PARAISO', city: 'Jijoca' },
    ...overrides,
  }
}

function page(
  items: Voucher[],
  totals?: ListVouchersResult['totals'],
  total = items.length,
): ListVouchersResult {
  return { items, total, limit: 20, offset: 0, totals }
}

function renderTela(options?: { user?: typeof COM_FLAG; url?: string }) {
  return renderWithProviders(<DetailedStatement />, {
    user: options?.user ?? COM_FLAG,
    initialEntries: [options?.url ?? '/financeiro/detalhado'],
  })
}

/** O último recorte que a tela pediu à API. */
function ultimoRecorte() {
  return mockListVouchers.mock.calls.at(-1)?.[0] ?? {}
}

afterEach(() => vi.clearAllMocks())

describe('DetailedStatement — gate de permissão (5.2)', () => {
  const arvore = (
    <Routes>
      <Route element={<RequirePermission requirement="canViewDetailedStatement" />}>
        <Route path="/financeiro/detalhado" element={<DetailedStatement />} />
      </Route>
      <Route path="/" element={<div>tela de início</div>} />
    </Routes>
  )

  it('com a flag, a rota abre a tela', async () => {
    mockListVouchers.mockResolvedValue(page([]))
    renderWithProviders(arvore, {
      user: COM_FLAG,
      initialEntries: ['/financeiro/detalhado'],
    })

    expect(await screen.findByRole('heading', { name: /extrato detalhado/i })).toBeInTheDocument()
  })

  it('sem a flag, a tela não renderiza e a rota redireciona para fora', async () => {
    mockListVouchers.mockResolvedValue(page([]))
    renderWithProviders(arvore, {
      user: SEM_FLAG,
      initialEntries: ['/financeiro/detalhado'],
    })

    expect(await screen.findByText('tela de início')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /extrato detalhado/i })).not.toBeInTheDocument()
    // Sem a tela, nenhuma consulta de recorte sai — o agregado monetário
    // nunca chega a ser pedido para quem não pode vê-lo.
    expect(mockListVouchers).not.toHaveBeenCalled()
  })
})

describe('DetailedStatement — colunas e ordem (5.3)', () => {
  it('apresenta as seis colunas do contrato, nessa ordem', async () => {
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'ABC-123' })]))
    renderTela()

    await screen.findByText('ABC-123')
    const cabecalhos = screen.getAllByRole('columnheader').map((th) => th.textContent?.trim())
    expect(cabecalhos).toEqual(['Código', 'Emissão', 'Uso', 'Cliente', 'Parceiro', 'Valor'])
  })

  it('cada linha traz código, emissão, uso, cliente, parceiro e valor', async () => {
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'ABC-123' })]))
    renderTela()

    const linha = (await screen.findByText('ABC-123')).closest('tr')!
    const celulas = within(linha)
      .getAllByRole('cell')
      // `\s` também no lugar do NBSP que o `Intl` põe entre "R$" e o número.
      .map((td) => td.textContent?.replace(/\s+/g, ' ').trim())
    expect(celulas).toEqual([
      'ABC-123',
      '01/03/2026',
      '10/03/2026',
      'Maria e João',
      'LAGOA DO PARAISO',
      'R$ 150,00',
    ])
  })

  it('pede a ordenação por data de uso à API — a página sozinha não garante a ordem entre páginas', async () => {
    mockListVouchers.mockResolvedValue(page([]))
    renderTela()

    await waitFor(() => expect(mockListVouchers).toHaveBeenCalled())
    expect(ultimoRecorte().sort).toBe('consumedAt')
  })

  it('apresenta as linhas na ordem em que a API as devolveu', async () => {
    mockListVouchers.mockResolvedValue(
      page([
        voucher({ id: 'v1', code: 'DIA-08', consumedAt: '2026-03-08T10:00:00.000Z' }),
        voucher({ id: 'v2', code: 'DIA-09', consumedAt: '2026-03-09T10:00:00.000Z' }),
        voucher({ id: 'v3', code: 'DIA-10', consumedAt: '2026-03-10T10:00:00.000Z' }),
      ]),
    )
    renderTela()

    await screen.findByText('DIA-08')
    const codigos = screen
      .getAllByRole('row')
      .map((tr) => tr.querySelector('td')?.textContent?.trim())
      .filter((texto) => texto?.startsWith('DIA-'))
    expect(codigos).toEqual(['DIA-08', 'DIA-09', 'DIA-10'])
  })
})

describe('DetailedStatement — filtros no endereço (5.4)', () => {
  it('reabrir a página com o recorte no endereço reproduz o mesmo recorte', async () => {
    mockListVouchers.mockResolvedValue(page([]))
    renderTela({
      url: '/financeiro/detalhado?establishment=est-1&period=2026-03&beneficiaryKind=COUPLE&status=CONSUMED&q=maria',
    })

    await waitFor(() => expect(mockListVouchers).toHaveBeenCalled())
    expect(ultimoRecorte()).toMatchObject({
      establishment: 'est-1',
      period: '2026-03',
      beneficiaryKind: 'COUPLE',
      status: 'CONSUMED',
      search: 'maria',
      withTotals: true,
      // O marcador da consulta do extrato detalhado (PP-327).
      view: 'detailed_statement',
    })
  })

  it('aplicar um filtro escreve no endereço e o recorte pedido acompanha', async () => {
    const user = userEvent.setup()
    mockListVouchers.mockResolvedValue(page([]))
    renderTela()

    await waitFor(() => expect(mockListVouchers).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: /filtros/i }))
    await user.click(await screen.findByLabelText('Tipo de cliente'))
    await user.click(await screen.findByRole('option', { name: /^PJ$/ }))
    await user.click(screen.getByRole('button', { name: /aplicar/i }))

    await waitFor(() => expect(ultimoRecorte()).toMatchObject({ beneficiaryKind: 'COMPANY' }))
  })
})

describe('DetailedStatement — recorte padrão ao abrir (5.4b)', () => {
  it('sem nada no endereço, pede os CONSUMIDOS do mês anterior', async () => {
    mockListVouchers.mockResolvedValue(page([]))
    renderTela()

    await waitFor(() =>
      expect(ultimoRecorte()).toMatchObject({ status: 'CONSUMED', period: previousMonth() }),
    )
  })

  it('um filtro explícito no endereço vence o padrão', async () => {
    mockListVouchers.mockResolvedValue(page([]))
    renderTela({ url: '/financeiro/detalhado?status=VALIDATED&period=2026-01' })

    await waitFor(() =>
      expect(ultimoRecorte()).toMatchObject({ status: 'VALIDATED', period: '2026-01' }),
    )
  })

  it('a primeira consulta já sai com os defaults — nunca uma passada sem filtro nenhum antes', async () => {
    mockListVouchers.mockResolvedValue(page([]))
    renderTela()

    await waitFor(() =>
      expect(ultimoRecorte()).toMatchObject({ status: 'CONSUMED', period: previousMonth() }),
    )
    // A consulta mais cara possível (todo status, todo período, com
    // withTotals) nunca chega a sair — nem como uma passada descartada antes
    // da certa.
    expect(mockListVouchers).toHaveBeenCalledTimes(1)
  })

  it('a mesma garantia vale sob StrictMode, que é como main.tsx monta a app', async () => {
    // Sem `strictMode: true` este caso passava enquanto, em dev, a primeira
    // consulta saía SEM status nem período (ver `ownUpdateRef` em
    // `use-list-state.ts`): o efeito de `initial` rodava duas vezes e a
    // segunda liberava a consulta antes da URL receber os defaults.
    mockListVouchers.mockResolvedValue(page([]))
    renderWithProviders(<DetailedStatement />, {
      user: COM_FLAG,
      initialEntries: ['/financeiro/detalhado'],
      strictMode: true,
    })

    await waitFor(() =>
      expect(ultimoRecorte()).toMatchObject({ status: 'CONSUMED', period: previousMonth() }),
    )
    for (const [params] of mockListVouchers.mock.calls) {
      expect(params).toMatchObject({ status: 'CONSUMED', period: previousMonth() })
    }
  })

  it('reentrar na mesma rota sem desmontar (clicar de novo no menu) volta ao padrão', async () => {
    const user = userEvent.setup()
    mockListVouchers.mockResolvedValue(page([]))
    renderWithProviders(
      <>
        <Link to="/financeiro/detalhado">ir para Extrato Detalhado</Link>
        <DetailedStatement />
      </>,
      {
        user: COM_FLAG,
        initialEntries: ['/financeiro/detalhado?status=VALIDATED&period=2026-01'],
      },
    )

    await waitFor(() =>
      expect(ultimoRecorte()).toMatchObject({ status: 'VALIDATED', period: '2026-01' }),
    )

    // O item do menu navega pro MESMO path, sem query string, sem desmontar
    // a tela (mesma instância do `DetailedStatement`).
    await user.click(screen.getByRole('link', { name: /ir para extrato detalhado/i }))

    await waitFor(() =>
      expect(ultimoRecorte()).toMatchObject({ status: 'CONSUMED', period: previousMonth() }),
    )
    // Nem na reentrada a consulta sai sobre a URL limpa: o render em que a
    // URL muda ainda não decidiu o padrão, e uma passada sem status/período
    // é a consulta mais cara possível (todo o universo, com withTotals).
    for (const [params] of mockListVouchers.mock.calls) {
      expect(params).toMatchObject({ status: expect.any(String), period: expect.any(String) })
    }
  })
})

describe('DetailedStatement — limpar o filtro depois do default (5.4c)', () => {
  it('limpar Status depois do default aplicado remove o filtro de verdade, não reaplica CONSUMED', async () => {
    const user = userEvent.setup()
    mockListVouchers.mockResolvedValue(page([]))
    renderTela()

    await waitFor(() => expect(ultimoRecorte()).toMatchObject({ status: 'CONSUMED' }))

    await user.click(screen.getByRole('button', { name: /filtros/i }))
    // O X ao lado do combobox de Status — único campo já selecionado quando o
    // painel abre (o default gravado na URL no mount).
    await user.click(screen.getByRole('button', { name: /limpar seleção/i }))
    await user.click(screen.getByRole('button', { name: /aplicar/i }))

    await waitFor(() => expect(ultimoRecorte().status).toBeUndefined())
    // O período, que ninguém tocou, continua no default.
    expect(ultimoRecorte().period).toBe(previousMonth())
  })
})

describe('DetailedStatement — rodapé do recorte inteiro (5.5)', () => {
  it('usa o total do filtro, não a soma da página', async () => {
    mockListVouchers.mockResolvedValue(
      page(
        [
          voucher({ id: 'v1', code: 'P-1', valueSnapshotCents: 15000 }),
          voucher({ id: 'v2', code: 'P-2', valueSnapshotCents: 15000 }),
        ],
        { count: 128, sumCents: 1920000, quantitativeCount: 0 },
        128,
      ),
    )
    renderTela()

    await screen.findByText('P-1')
    // A página soma R$ 300,00; o recorte soma R$ 19.200,00 — é o do recorte
    // que o rodapé mostra.
    expect(screen.getByText(/R\$\s*19\.200,00/)).toBeInTheDocument()
    expect(screen.getByText(/Total do recorte \(128 vouchers\)/i)).toBeInTheDocument()
  })

  it('N e Q do rodapé saem os dois em pt-BR (review da PR #140)', async () => {
    mockListVouchers.mockResolvedValue(
      page(
        [voucher({ id: 'v1', code: 'P-1' })],
        { count: 3702, sumCents: 1920000, quantitativeCount: 1234 },
        3702,
      ),
    )
    renderTela()

    await screen.findByText('P-1')
    expect(
      screen.getByText(/Total do recorte \(2\.468 vouchers · 1\.234 quantitativos\)/i),
    ).toBeInTheDocument()
  })

  it('sem permissão de agregado monetário, o rodapé não inventa zero', async () => {
    mockListVouchers.mockResolvedValue(
      page([voucher({ id: 'v1', code: 'P-1' })], { count: 3, quantitativeCount: 0 }, 3),
    )
    renderTela()

    await screen.findByText('P-1')
    expect(screen.getByText(/Total do recorte \(3 vouchers\)/i)).toBeInTheDocument()
    expect(screen.queryByText(/R\$\s*0,00/)).not.toBeInTheDocument()
  })
})

describe('DetailedStatement — referência quantitativa (5.6, PP-95)', () => {
  it('a linha mostra "—" com o selo, destacada, e a contagem vai à parte no rodapé', async () => {
    mockListVouchers.mockResolvedValue(
      page(
        [
          voucher({ id: 'v1', code: 'FIN-1', valueSnapshotCents: 15000 }),
          voucher({
            id: 'v2',
            code: 'QTD-1',
            valueSnapshotCents: 0,
            quantitativeReference: true,
          }),
        ],
        { count: 2, sumCents: 15000, quantitativeCount: 1 },
        2,
      ),
    )
    renderTela()

    const linha = (await screen.findByText('QTD-1')).closest('tr')!
    expect(within(linha).getByText('Referência quantitativa')).toBeInTheDocument()
    expect(within(linha).getByText('—')).toBeInTheDocument()
    expect(within(linha).queryByText(/R\$/)).not.toBeInTheDocument()
    expect(linha).toHaveAttribute('data-slot', 'quantitative-row')
    expect(linha.className).toContain('bg-quantitative')

    const financeira = screen.getByText('FIN-1').closest('tr')!
    expect(financeira.className).not.toContain('bg-quantitative')

    // N e Q não se sobrepõem: `count` da API inclui o quantitativo.
    expect(screen.getByText(/Total do recorte \(1 voucher · 1 quantitativo\)/i)).toBeInTheDocument()
    // O total continua só o financeiro.
    expect(screen.getByText(/R\$\s*150,00/, { selector: 'p' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/R\$\s*0,00/)
  })

  it('sem quantitativo, o rodapé não fala deles', async () => {
    mockListVouchers.mockResolvedValue(
      page(
        [voucher({ id: 'v1', code: 'FIN-1', valueSnapshotCents: 15000 })],
        { count: 1, sumCents: 15000, quantitativeCount: 0 },
        1,
      ),
    )
    renderTela()

    await screen.findByText('FIN-1')
    expect(screen.getByText(/Total do recorte \(1 voucher\)/i)).toBeInTheDocument()
    expect(screen.queryByText(/quantitativo/i)).not.toBeInTheDocument()
  })
})

describe('DetailedStatement — subtotal por dia (5.7)', () => {
  it('soma as linhas do dia na página, e a referência quantitativa não entra', async () => {
    mockListVouchers.mockResolvedValue(
      page([
        voucher({
          id: 'v1',
          code: 'D8-A',
          consumedAt: '2026-03-08T10:00:00.000Z',
          valueSnapshotCents: 10000,
        }),
        voucher({
          id: 'v2',
          code: 'D8-B',
          consumedAt: '2026-03-08T18:00:00.000Z',
          valueSnapshotCents: 25000,
        }),
        voucher({
          id: 'v3',
          code: 'D8-Q',
          consumedAt: '2026-03-08T19:00:00.000Z',
          valueSnapshotCents: 99900,
          quantitativeReference: true,
        }),
        voucher({
          id: 'v4',
          code: 'D9-A',
          consumedAt: '2026-03-09T10:00:00.000Z',
          valueSnapshotCents: 5000,
        }),
      ]),
    )
    const { container } = renderTela()

    await screen.findByText('D8-A')
    const subtotais = Array.from(container.querySelectorAll('[data-slot="day-subtotal"]')).map(
      (tr) => tr.textContent?.replace(/\s+/g, ' ').trim(),
    )

    expect(subtotais).toHaveLength(2)
    expect(subtotais[0]).toMatch(/08\/03\/2026/)
    expect(subtotais[0]).toMatch(/R\$\s*350,00/)
    expect(subtotais[1]).toMatch(/09\/03\/2026/)
    expect(subtotais[1]).toMatch(/R\$\s*50,00/)
  })

  it('um dia só com referências quantitativas mostra "—" no subtotal, nunca "R$ 0,00"', async () => {
    mockListVouchers.mockResolvedValue(
      page(
        [
          voucher({
            id: 'v1',
            code: 'D8-Q',
            consumedAt: '2026-03-08T19:00:00.000Z',
            valueSnapshotCents: 0,
            quantitativeReference: true,
          }),
          voucher({
            id: 'v2',
            code: 'D9-A',
            consumedAt: '2026-03-09T10:00:00.000Z',
            valueSnapshotCents: 5000,
          }),
        ],
        { count: 2, sumCents: 5000, quantitativeCount: 1 },
      ),
    )
    const { container } = renderTela()

    await screen.findByText('D8-Q')
    const subtotais = Array.from(container.querySelectorAll('[data-slot="day-subtotal"]')).map(
      (tr) => tr.textContent?.replace(/\s+/g, ' ').trim(),
    )

    expect(subtotais[0]).toMatch(/08\/03\/2026\s*—$/)
    expect(subtotais[0]).not.toMatch(/R\$/)
    expect(subtotais[1]).toMatch(/R\$\s*50,00/)
  })

  it('um recorte só com referências quantitativas mostra "—" no total, nunca "R$ 0,00"', async () => {
    mockListVouchers.mockResolvedValue(
      page(
        [
          voucher({
            id: 'v1',
            code: 'Q-1',
            valueSnapshotCents: 0,
            quantitativeReference: true,
          }),
        ],
        { count: 1, sumCents: 0, quantitativeCount: 1 },
      ),
    )
    const { container } = renderTela()

    await screen.findByText('Q-1')
    const rotulo = /Total do recorte \(0 vouchers · 1 quantitativo\)/i
    expect(screen.getByText(rotulo)).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/R\$\s*0,00/)
  })

  it('marca o ÚLTIMO grupo como parcial quando a página não chega ao fim do recorte', async () => {
    mockListVouchers.mockResolvedValue({
      items: [
        voucher({ id: 'v1', code: 'D8-A', consumedAt: '2026-03-08T10:00:00.000Z' }),
        voucher({ id: 'v2', code: 'D9-A', consumedAt: '2026-03-09T10:00:00.000Z' }),
      ],
      total: 50,
      limit: 20,
      offset: 0,
    })
    const { container } = renderTela()

    await screen.findByText('D9-A')
    const subtotais = Array.from(container.querySelectorAll('[data-slot="day-subtotal"]')).map(
      (tr) => tr.textContent?.replace(/\s+/g, ' ').trim(),
    )

    expect(subtotais).toHaveLength(2)
    // Primeira página (offset 0): o primeiro grupo não pode continuar nada anterior.
    expect(subtotais[0]).not.toMatch(/parcial/i)
    // Mas há recorte depois desta página: o último grupo pode continuar nela.
    expect(subtotais[1]).toMatch(/parcial/i)
  })

  it('marca o PRIMEIRO grupo como parcial quando a página não é a primeira do recorte', async () => {
    mockListVouchers.mockResolvedValue({
      items: [voucher({ id: 'v1', code: 'D8-A', consumedAt: '2026-03-08T10:00:00.000Z' })],
      total: 50,
      limit: 20,
      offset: 20,
    })
    const { container } = renderTela({ url: '/financeiro/detalhado?page=2' })

    await screen.findByText('D8-A')
    const subtotal = container.querySelector('[data-slot="day-subtotal"]')?.textContent

    expect(subtotal).toMatch(/parcial/i)
  })
})

describe('DetailedStatement — export (5.8)', () => {
  it('leva o recorte aplicado, nunca a paginação da tela', async () => {
    const user = userEvent.setup()
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'P-1' })]))
    renderTela({
      url: '/financeiro/detalhado?establishment=est-1&period=2026-03&status=CONSUMED&q=maria&page=2',
    })

    await screen.findByText('P-1')
    await user.click(screen.getByRole('button', { name: /planilha/i }))

    await waitFor(() => expect(mockDownloadExport).toHaveBeenCalled())
    const [formato, filtros] = mockDownloadExport.mock.calls[0]
    expect(formato).toBe('xlsx')
    expect(filtros).toEqual({
      establishment: 'est-1',
      period: '2026-03',
      status: 'CONSUMED',
      search: 'maria',
      beneficiaryKind: undefined,
    })
  })

  it('o botão de PDF pede o mesmo recorte no outro formato', async () => {
    const user = userEvent.setup()
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'P-1' })]))
    renderTela({ url: '/financeiro/detalhado?establishment=est-1' })

    await screen.findByText('P-1')
    await user.click(screen.getByRole('button', { name: /pdf/i }))

    await waitFor(() => expect(mockDownloadExport).toHaveBeenCalled())
    expect(mockDownloadExport.mock.calls[0][0]).toBe('pdf')
    expect(mockDownloadExport.mock.calls[0][1]).toMatchObject({ establishment: 'est-1' })
  })

  it('o recorte acima do teto vira orientação de estreitar o filtro, não erro cru', async () => {
    const user = userEvent.setup()
    const { notify } = await import('../components/@core/CustomToast')
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'P-1' })]))
    // O erro REAL que a rota devolve: um `ApiError` com o código estável e a
    // prosa do backend, que é INGLESA. A versão anterior deste teste injetava
    // uma frase em português no próprio mock e depois afirmava que ela
    // aparecia — passava sem provar nada sobre tradução, porque conferia o
    // mock, não a tela.
    mockDownloadExport.mockRejectedValueOnce(
      new ApiError({
        message: 'A API respondeu com status 422 ao gerar o export',
        status: 422,
        responseBody: {
          code: 'VOUCHER_EXPORT_ROW_LIMIT_EXCEEDED',
          message:
            "The filtered recorte has 25000 rows, above the export's limit of 20000. Narrow the filter (a shorter period, a single establishment) and try again.",
        },
      }),
    )
    renderTela()

    await screen.findByText('P-1')
    await user.click(screen.getByRole('button', { name: /planilha/i }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [, description] = vi.mocked(notify.error).mock.calls[0]
    expect(description).toMatch(/estreite o filtro/i)
    // E nada do inglês do servidor chega ao operador.
    expect(description).not.toMatch(/recorte has|limit of|Narrow the filter/)
  })

  it('o limite de downloads tem aviso próprio, com o tempo de espera da API (PP-325)', async () => {
    const user = userEvent.setup()
    const { notify } = await import('../components/@core/CustomToast')
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'P-1' })]))
    mockDownloadExport.mockRejectedValueOnce(
      new ApiError({
        message: 'A API respondeu com status 429',
        status: 429,
        retryAfterSeconds: 240,
        responseBody: { statusCode: 429, message: 'Rate limit exceeded.' },
      }),
    )
    renderTela()

    await screen.findByText('P-1')
    await user.click(screen.getByRole('button', { name: /pdf/i }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [, description] = vi.mocked(notify.error).mock.calls[0]
    expect(description).toBe('Muitos downloads em sequência. Aguarde 4 minutos e tente de novo.')
    expect(description).not.toMatch(/Rate limit|Não foi possível gerar/)
  })

  it('o limite sem tempo na resposta dá o mesmo aviso, com a espera padrão — na planilha também', async () => {
    const user = userEvent.setup()
    const { notify } = await import('../components/@core/CustomToast')
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'P-1' })]))
    // Sem `retryAfterSeconds`: um proxy que tira o cabeçalho, ou uma API que
    // ainda não o expõe no CORS.
    mockDownloadExport.mockRejectedValueOnce(
      new ApiError({
        message: 'A API respondeu com status 429',
        status: 429,
        responseBody: { statusCode: 429, message: 'Rate limit exceeded.' },
      }),
    )
    renderTela()

    await screen.findByText('P-1')
    await user.click(screen.getByRole('button', { name: /planilha/i }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [, description] = vi.mocked(notify.error).mock.calls[0]
    expect(description).toBe(
      'Muitos downloads em sequência. Aguarde alguns minutos e tente de novo.',
    )
  })

  it('outra falha de download continua com a mensagem de falha, não a de limite', async () => {
    const user = userEvent.setup()
    const { notify } = await import('../components/@core/CustomToast')
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'P-1' })]))
    mockDownloadExport.mockRejectedValueOnce(
      new ApiError({
        message: 'A API respondeu com status 418',
        status: 418,
        responseBody: { statusCode: 418, message: 'Unexpected failure.' },
      }),
    )
    renderTela()

    await screen.findByText('P-1')
    await user.click(screen.getByRole('button', { name: /pdf/i }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [, description] = vi.mocked(notify.error).mock.calls[0]
    expect(description).toBe('Não foi possível gerar o extrato detalhado.')
    expect(description).not.toMatch(/Muitos downloads/)
  })

  it('mostra "Gerando..." e desabilita os dois botões enquanto o export está em andamento', async () => {
    const user = userEvent.setup()
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'P-1' })]))
    let resolveExport!: () => void
    mockDownloadExport.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveExport = resolve
        }),
    )
    renderTela()

    await screen.findByText('P-1')
    const botaoPlanilha = screen.getByRole('button', { name: /planilha/i })
    const botaoPdf = screen.getByRole('button', { name: /pdf/i })

    await user.click(botaoPlanilha)

    expect(await screen.findByText(/gerando/i)).toBeInTheDocument()
    expect(botaoPlanilha).toBeDisabled()
    expect(botaoPdf).toBeDisabled()

    // Um segundo clique nesse meio-tempo não dispara uma segunda chamada.
    await user.click(botaoPlanilha)
    expect(mockDownloadExport).toHaveBeenCalledTimes(1)

    resolveExport()
    await waitFor(() => expect(botaoPlanilha).not.toBeDisabled())
  })
})

describe('DetailedStatement — carregando, vazio e erro (5.9)', () => {
  it('carregando: esqueleto no lugar das linhas', () => {
    mockListVouchers.mockReturnValue(new Promise(() => {}))
    const { container } = renderTela()

    expect(container.querySelectorAll('[data-slot="skeleton-row"]').length).toBeGreaterThan(0)
    expect(screen.queryByText(/nenhum voucher/i)).not.toBeInTheDocument()
  })

  it('vazio: diz que o recorte não tem voucher, sem rodapé de total', async () => {
    mockListVouchers.mockResolvedValue(page([], { count: 0, sumCents: 0, quantitativeCount: 0 }, 0))
    renderTela()

    expect(await screen.findByText(/nenhum voucher com esses filtros/i)).toBeInTheDocument()
    expect(screen.queryByText(/Total do recorte/i)).not.toBeInTheDocument()
  })

  it('403: diz que o perfil não tem acesso — nunca o status cru', async () => {
    mockListVouchers.mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 403', status: 403 }),
    )
    renderTela()

    const aviso = await screen.findByText(/seu perfil não tem acesso ao extrato detalhado/i)
    expect(aviso).toBeInTheDocument()
    expect(screen.queryByText(/403/)).not.toBeInTheDocument()
  })

  it('400: aponta o filtro inválido', async () => {
    mockListVouchers.mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 400', status: 400 }),
    )
    renderTela()

    expect(await screen.findByText(/filtro inválido/i)).toBeInTheDocument()
  })

  // `isNetworkError` é derivado: um ApiError SEM status é o erro de rede.
  it('erro de rede: a frase comum de sem resposta do servidor', async () => {
    mockListVouchers.mockRejectedValue(new ApiError({ message: 'Falha de rede' }))
    renderTela()

    expect(await screen.findByText(/sem resposta do servidor/i)).toBeInTheDocument()
  })
})

describe('DetailedStatement — atalho para a conta do parceiro (PP-142, 5.12)', () => {
  const REVISOR = paganaUser({ permissions: ['canViewDetailedStatement', 'canReviewStatements'] })

  it('com UM parceiro no recorte, oferece o atalho para a conta dele, no mesmo período', async () => {
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'ABC-123' })]))
    renderTela({
      user: REVISOR,
      url: '/financeiro/detalhado?establishment=est-1&period=2026-03',
    })

    const atalho = await screen.findByRole('link', { name: /ver conta do parceiro/i })
    expect(atalho).toHaveAttribute('href', '/financeiro/parceiros/est-1/conta?period=2026-03')
  })

  it('sem parceiro no recorte, o atalho não é oferecido', async () => {
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'ABC-123' })]))
    renderTela({ user: REVISOR })

    await screen.findByText('ABC-123')
    expect(screen.queryByRole('link', { name: /ver conta do parceiro/i })).not.toBeInTheDocument()
  })

  it('com parceiro no recorte mas sem a permissão da conta, o atalho não é oferecido', async () => {
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'ABC-123' })]))
    renderTela({ user: COM_FLAG, url: '/financeiro/detalhado?establishment=est-1' })

    await screen.findByText('ABC-123')
    expect(screen.queryByRole('link', { name: /ver conta do parceiro/i })).not.toBeInTheDocument()
  })
})

describe('DetailedStatement — chegada pelo atalho do Fechamento (PP-323)', () => {
  it('abre com o filtro de parceiro preenchido com o NOME e lista só os dados dele', async () => {
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'ABC-123' })]))
    // O endereço que `detailedStatementPath` monta para a linha do Fechamento.
    renderTela({ url: '/financeiro/detalhado?establishment=est-1&period=2026-08&status=CONSUMED' })

    expect(await screen.findByText('Parceiro: LAGOA DO PARAISO')).toBeInTheDocument()
    expect(ultimoRecorte()).toMatchObject({
      establishment: 'est-1',
      period: '2026-08',
      status: 'CONSUMED',
    })
    expect(document.body).not.toHaveTextContent('undefined')
  })

  it('um endereço antigo com `establishment=undefined` não vira filtro nem texto', async () => {
    // O link que a lista do Fechamento montava antes da correção — ainda vivo
    // em favorito, histórico e aba aberta.
    mockListVouchers.mockResolvedValue(page([voucher({ id: 'v1', code: 'ABC-123' })]))
    renderTela({
      url: '/financeiro/detalhado?establishment=undefined&period=2026-08&status=CONSUMED',
    })

    await screen.findByText('ABC-123')
    expect(ultimoRecorte()).not.toHaveProperty('establishment')
    expect(ultimoRecorte()).toMatchObject({ period: '2026-08', status: 'CONSUMED' })
    expect(screen.queryByRole('button', { name: 'Remover filtro Parceiro' })).toBeNull()
    expect(document.body).not.toHaveTextContent('undefined')
  })
})
