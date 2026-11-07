import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { PartnerAccount } from './PartnerAccount'
import { RequirePermission } from '../routes'
import {
  createAccountAdjustment,
  downloadAccountExport,
  getAccountSummary,
  listAccountEntries,
} from '../features/account/api/account-api'
import { currentMonth } from '../features/account/account'
import type { AccountEntry, AccountSummary } from '../features/account/types/account.types'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

vi.mock('../features/account/api/account-api', () => ({
  getAccountSummary: vi.fn(),
  listAccountEntries: vi.fn(),
  createAccountAdjustment: vi.fn(),
  downloadAccountExport: vi.fn(() => Promise.resolve()),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(() =>
    Promise.resolve({ id: 'est-1', name: 'Padaria São João', city: 'Goiânia' }),
  ),
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 })),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const mockSummary = vi.mocked(getAccountSummary)
const mockEntries = vi.mocked(listAccountEntries)
const mockAdjust = vi.mocked(createAccountAdjustment)
const mockExport = vi.mocked(downloadAccountExport)
const mockNotify = vi.mocked(notify)

/** Quem revisa extratos: a flag que a rota exige, a mesma da API. */
const REVISOR = paganaUser({ permissions: ['canReviewStatements'] })
const SEM_FLAG = paganaUser({ permissions: ['canReadQrCodeAndCode'] })

const PERIODO = '2026-06'

function summary(overrides: Partial<AccountSummary> = {}): AccountSummary {
  return {
    establishmentId: 'est-1',
    period: PERIODO,
    asOf: '2026-06-30T15:00:00.000Z',
    currentBalanceCents: 14200,
    openingBalanceCents: 7000,
    creditsCents: 7500,
    debitsCents: 1000,
    closingBalanceCents: 13500,
    creditCount: 3,
    debitCount: 1,
    quantitativeCount: 0,
    ...overrides,
  }
}

function entry(overrides: Partial<AccountEntry> & Pick<AccountEntry, 'id'>): AccountEntry {
  return {
    occurredAt: '2026-06-05T15:00:00.000Z',
    period: PERIODO,
    direction: 'CREDIT',
    kind: 'VOUCHER_CONSUMED',
    amountCents: 5000,
    quantity: 1,
    quantitative: false,
    balanceAfterCents: 12000,
    note: null,
    createdByUserId: null,
    voucher: { id: 'v1', code: 'K7M2QX', beneficiaryName: 'Maria Silva' },
    exception: null,
    statement: null,
    ...overrides,
  }
}

const page = (items: AccountEntry[], total = items.length) => ({
  items,
  total,
  limit: 50,
  offset: 0,
})

/** Uma conta com uma entrada, uma saída e uma cortesia — o mínimo que a tabela precisa mostrar. */
const LINHAS = [
  entry({ id: 'e1' }),
  entry({
    id: 'e2',
    direction: 'DEBIT',
    kind: 'MANUAL_ADJUSTMENT',
    amountCents: 1000,
    balanceAfterCents: 11000,
    note: 'Desconto negociado em reunião',
    voucher: null,
    occurredAt: '2026-06-25T15:00:00.000Z',
  }),
  entry({
    id: 'e3',
    voucher: { id: 'v3', code: 'CORT01', beneficiaryName: 'Ana Lima' },
    quantitative: true,
    amountCents: 0,
    balanceAfterCents: 11000,
    occurredAt: '2026-06-26T15:00:00.000Z',
  }),
]

function renderConta(options?: { user?: typeof REVISOR; url?: string }) {
  return renderWithProviders(
    <Routes>
      <Route element={<RequirePermission requirement="canReviewStatements" />}>
        <Route path="/financeiro/parceiros/:partnerId/conta" element={<PartnerAccount />} />
      </Route>
      <Route path="/" element={<div>tela de início</div>} />
    </Routes>,
    {
      user: options?.user ?? REVISOR,
      initialEntries: [options?.url ?? `/financeiro/parceiros/est-1/conta?period=${PERIODO}`],
    },
  )
}

function comDados() {
  mockSummary.mockResolvedValue(summary())
  mockEntries.mockResolvedValue(page(LINHAS))
}

/** O último recorte que a tela pediu à API de lançamentos. */
const ultimoRecorte = () => mockEntries.mock.calls.at(-1)?.[1] ?? {}

afterEach(() => vi.clearAllMocks())

describe('PartnerAccount — gate de permissão (5.1)', () => {
  it('com a flag de revisão, a rota abre a tela', async () => {
    comDados()
    renderConta()

    expect(await screen.findByRole('heading', { name: /conta do parceiro/i })).toBeInTheDocument()
  })

  it('sem a flag, a tela não renderiza, a rota redireciona e nada é pedido à API', async () => {
    comDados()
    renderConta({ user: SEM_FLAG })

    expect(await screen.findByText('tela de início')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /conta do parceiro/i })).not.toBeInTheDocument()
    expect(mockSummary).not.toHaveBeenCalled()
    expect(mockEntries).not.toHaveBeenCalled()
  })

  it('mostra o nome do parceiro no cabeçalho', async () => {
    comDados()
    renderConta()

    expect(await screen.findByText(/Padaria São João/)).toBeInTheDocument()
  })
})

describe('PartnerAccount — o saldo pelo que ele significa (5.3, 5.4)', () => {
  it('um saldo positivo é o que o parceiro tem a receber', async () => {
    comDados()
    renderConta()

    const saldo = await screen.findByText('A receber pelo parceiro')
    const cartao = saldo.closest('[data-slot="current-balance"]') as HTMLElement
    expect(cartao).toHaveAttribute('data-credit', 'false')
    expect(cartao.textContent).toMatch(/142,00/)
  })

  it('um saldo negativo é crédito da GAV, e não um número negativo a receber', async () => {
    mockSummary.mockResolvedValue(summary({ currentBalanceCents: -2500 }))
    mockEntries.mockResolvedValue(page(LINHAS))
    renderConta()

    const rotulo = await screen.findByText('Crédito da GAV com o parceiro')
    const cartao = rotulo.closest('[data-slot="current-balance"]') as HTMLElement
    expect(cartao).toHaveAttribute('data-credit', 'true')
    // O VALOR sai sem o sinal — o sinal já está no rótulo. (O carimbo de data do
    // cartão tem um hífen próprio, então a checagem é sobre o valor.)
    const valor = within(cartao).getByText(/25,00/)
    expect(valor.textContent).not.toContain('-')
    expect(screen.queryByText('A receber pelo parceiro')).not.toBeInTheDocument()
  })

  it('um saldo inicial ou final negativo também é dito como crédito', async () => {
    mockSummary.mockResolvedValue(summary({ openingBalanceCents: -100, closingBalanceCents: -50 }))
    mockEntries.mockResolvedValue(page(LINHAS))
    renderConta()

    const resumo = (await screen.findByText('Saldo inicial')).closest(
      '[data-slot="period-summary"]',
    ) as HTMLElement
    expect(within(resumo).getAllByText('Crédito da GAV com o parceiro')).toHaveLength(2)
  })

  it('o resumo do período vem da API e não da soma das linhas carregadas', async () => {
    // Três linhas visíveis somariam 50; o período tem 7500 de entradas.
    comDados()
    renderConta()

    const resumo = (await screen.findByText('Saldo inicial')).closest(
      '[data-slot="period-summary"]',
    ) as HTMLElement
    const texto = resumo.textContent?.replace(/\s+/g, ' ') ?? ''
    expect(texto).toMatch(/75,00/)
    expect(texto).toMatch(/70,00/) // saldo inicial
    expect(texto).toMatch(/135,00/) // saldo final
    expect(texto).toContain('3 lançamento(s)')
    expect(texto).toContain('1 lançamento(s)')
  })
})

describe('PartnerAccount — o recorte na URL (5.5)', () => {
  it('abre no período e nos filtros do endereço, e os manda à API', async () => {
    comDados()
    renderConta({
      url: '/financeiro/parceiros/est-1/conta?period=2026-04&direction=DEBIT&kind=MANUAL_ADJUSTMENT',
    })

    await screen.findByText(/Padaria São João/)
    await waitFor(() => expect(mockEntries).toHaveBeenCalled())
    expect(ultimoRecorte()).toMatchObject({
      period: '2026-04',
      direction: 'DEBIT',
      kind: 'MANUAL_ADJUSTMENT',
    })
    expect(mockSummary).toHaveBeenCalledWith('est-1', { period: '2026-04' })
    expect(screen.getByLabelText('Mês')).toHaveValue('2026-04')
    expect(screen.getByLabelText('Direção')).toHaveValue('DEBIT')
    expect(screen.getByLabelText('Tipo')).toHaveValue('MANUAL_ADJUSTMENT')
  })

  it('sem período no endereço, vale o mês corrente — sempre explícito na chamada', async () => {
    comDados()
    renderConta({ url: '/financeiro/parceiros/est-1/conta' })

    await waitFor(() => expect(mockSummary).toHaveBeenCalled())
    expect(mockSummary).toHaveBeenCalledWith('est-1', { period: currentMonth() })
  })

  it('trocar o mês relê o resumo e a lista do mês novo', async () => {
    comDados()
    renderConta()
    await screen.findByText('A receber pelo parceiro')

    fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2026-05' } })

    await waitFor(() =>
      expect(mockSummary).toHaveBeenLastCalledWith('est-1', { period: '2026-05' }),
    )
    expect(ultimoRecorte()).toMatchObject({ period: '2026-05' })
  })
})

describe('PartnerAccount — a tabela (5.6, 5.7, 5.8)', () => {
  it('apresenta momento, descrição, tipo, valor e saldo após, nessa ordem', async () => {
    comDados()
    renderConta()

    await screen.findByText(/K7M2QX/)
    const cabecalhos = screen.getAllByRole('columnheader').map((th) => th.textContent?.trim())
    expect(cabecalhos).toEqual(['Data', 'Descrição', 'Tipo', 'Valor', 'Saldo após'])
  })

  it('descreve cada linha pela origem, e a do ajuste mostra a justificativa', async () => {
    comDados()
    renderConta()

    expect(await screen.findByText('Consumo de voucher — K7M2QX · Maria Silva')).toBeInTheDocument()
    expect(screen.getByText('Ajuste manual — Desconto negociado em reunião')).toBeInTheDocument()
  })

  it('a entrada leva sinal positivo, a saída sinal negativo, e o saldo é o POSTERIOR à linha', async () => {
    comDados()
    renderConta()

    const entrada = (await screen.findByText(/K7M2QX/)).closest('tr')!
    const celulasEntrada = within(entrada)
      .getAllByRole('cell')
      .map((td) => td.textContent?.replace(/\s+/g, ' ').trim())
    expect(celulasEntrada[3]).toMatch(/^\+R\$ 50,00$/)
    expect(celulasEntrada[4]).toBe('R$ 120,00')

    const saida = screen.getByText(/Desconto negociado/).closest('tr')!
    const celulasSaida = within(saida)
      .getAllByRole('cell')
      .map((td) => td.textContent?.replace(/\s+/g, ' ').trim())
    expect(celulasSaida[3]).toMatch(/^-R\$ 10,00$/)
    // 120 − 10: o saldo da linha é o depois dela, não o anterior.
    expect(celulasSaida[4]).toBe('R$ 110,00')
  })

  it('uma linha quantitativa aparece sem valor e marcada como cortesia', async () => {
    comDados()
    renderConta()

    await screen.findByText(/K7M2QX/)
    const linha = document.querySelector('[data-slot="quantitative-row"]') as HTMLElement
    expect(linha).not.toBeNull()
    expect(within(linha).getByText('Cortesia')).toBeInTheDocument()
    expect(linha.textContent).not.toMatch(/R\$\s*0,00/)
  })

  it('o filtro de direção vai ao servidor — não filtra a página carregada', async () => {
    comDados()
    renderConta()
    await screen.findByText(/K7M2QX/)

    await userEvent.selectOptions(screen.getByLabelText('Direção'), 'DEBIT')

    await waitFor(() => expect(ultimoRecorte()).toMatchObject({ direction: 'DEBIT' }))
    expect(ultimoRecorte()).toMatchObject({ period: PERIODO, limit: 50, offset: 0 })
  })

  it('o filtro de tipo vai ao servidor', async () => {
    comDados()
    renderConta()
    await screen.findByText(/K7M2QX/)

    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'STATEMENT_PAID')

    await waitFor(() => expect(ultimoRecorte()).toMatchObject({ kind: 'STATEMENT_PAID' }))
  })

  it('pagina contra o servidor', async () => {
    mockSummary.mockResolvedValue(summary())
    mockEntries.mockResolvedValue(page(LINHAS, 120))
    renderConta()
    await screen.findByText(/K7M2QX/)

    await userEvent.click(screen.getByRole('button', { name: /próxima|next/i }).closest('button')!)

    await waitFor(() => expect(ultimoRecorte()).toMatchObject({ offset: 50, limit: 50 }))
  })
})

describe('PartnerAccount — o ajuste (5.9, 5.10)', () => {
  const abrirDialogo = async () => {
    await screen.findByText(/K7M2QX/)
    await userEvent.click(screen.getByRole('button', { name: /lançar ajuste/i }))
    return screen.findByRole('dialog', { name: /lançar ajuste na conta/i })
  }

  it('a confirmação fica impedida sem valor e sem justificativa, e o motivo está no DOM', async () => {
    comDados()
    renderConta()
    const dialogo = await abrirDialogo()

    const confirmar = within(dialogo).getByRole('button', { name: 'Lançar ajuste' })
    expect(confirmar).toBeDisabled()

    // O motivo é acessível: o botão o aponta por `aria-describedby`.
    const razoes = document.getElementById(confirmar.getAttribute('aria-describedby')!)
    expect(razoes?.textContent).toContain('Informe o valor do ajuste.')
    expect(razoes?.textContent).toContain('Informe a justificativa do ajuste.')
    expect(razoes?.textContent).toContain('entrada ou uma saída')
  })

  it('a data não aceita o futuro', async () => {
    comDados()
    renderConta()
    const dialogo = await abrirDialogo()

    const data = within(dialogo).getByLabelText('Data') as HTMLInputElement
    expect(data.max).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    await userEvent.click(within(dialogo).getByLabelText(/Saída/))
    await userEvent.type(within(dialogo).getByLabelText('Valor'), '150,00')
    await userEvent.type(within(dialogo).getByLabelText('Justificativa'), 'Desconto negociado')
    fireEvent.change(data, { target: { value: '2999-12-31' } })

    expect(within(dialogo).getByRole('button', { name: 'Lançar ajuste' })).toBeDisabled()
    expect(dialogo.textContent).toContain('A data não pode ser futura.')
  })

  it('uma justificativa curta ainda impede, dizendo o mínimo', async () => {
    comDados()
    renderConta()
    const dialogo = await abrirDialogo()

    await userEvent.click(within(dialogo).getByLabelText(/Saída/))
    await userEvent.type(within(dialogo).getByLabelText('Valor'), '150,00')
    await userEvent.type(within(dialogo).getByLabelText('Justificativa'), 'ok')

    expect(within(dialogo).getByRole('button', { name: 'Lançar ajuste' })).toBeDisabled()
    expect(dialogo.textContent).toContain('pelo menos 10 caracteres')
  })

  it('preenchido, habilita e lança em centavos, com a justificativa aparada', async () => {
    comDados()
    mockAdjust.mockResolvedValue(entry({ id: 'novo' }))
    renderConta()
    const dialogo = await abrirDialogo()

    await userEvent.click(within(dialogo).getByLabelText(/Saída/))
    await userEvent.type(within(dialogo).getByLabelText('Valor'), '150,50')
    await userEvent.type(
      within(dialogo).getByLabelText('Justificativa'),
      '  Desconto negociado com o parceiro  ',
    )
    const confirmar = within(dialogo).getByRole('button', { name: 'Lançar ajuste' })
    expect(confirmar).toBeEnabled()
    await userEvent.click(confirmar)

    await waitFor(() => expect(mockAdjust).toHaveBeenCalledTimes(1))
    const [id, corpo] = mockAdjust.mock.calls[0]
    expect(id).toBe('est-1')
    expect(corpo).toMatchObject({
      direction: 'DEBIT',
      amountCents: 15050,
      note: 'Desconto negociado com o parceiro',
    })
    // A data abre no último dia do período em tela — o mês em que a linha vai aparecer.
    // E o instante é o fim do dia em BRT fixo, nunca o meio-dia UTC.
    expect(corpo.occurredAt).toBe('2026-06-30T23:59:59.999-03:00')
  })

  it('um ajuste confirmado faz a linha aparecer e o saldo mudar, sem recarregar a página', async () => {
    mockSummary.mockResolvedValueOnce(summary({ currentBalanceCents: 14200 }))
    mockEntries.mockResolvedValueOnce(page(LINHAS))
    renderConta()
    const dialogo = await abrirDialogo()
    expect(
      (await screen.findByText('A receber pelo parceiro')).closest('div')!.textContent,
    ).toMatch(/142,00/)

    // A API, depois do lançamento: uma linha a mais e o saldo 100,00 menor.
    mockAdjust.mockResolvedValue(entry({ id: 'novo' }))
    mockSummary.mockResolvedValue(summary({ currentBalanceCents: 4200 }))
    mockEntries.mockResolvedValue(
      page([
        ...LINHAS,
        entry({
          id: 'novo',
          direction: 'DEBIT',
          kind: 'MANUAL_ADJUSTMENT',
          amountCents: 10000,
          balanceAfterCents: 1000,
          note: 'Acerto lançado agora mesmo',
          voucher: null,
        }),
      ]),
    )

    await userEvent.click(within(dialogo).getByLabelText(/Saída/))
    await userEvent.type(within(dialogo).getByLabelText('Valor'), '100,00')
    await userEvent.type(
      within(dialogo).getByLabelText('Justificativa'),
      'Acerto lançado agora mesmo',
    )
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Lançar ajuste' }))

    expect(
      await screen.findByText('Ajuste manual — Acerto lançado agora mesmo'),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(
        screen.getByText('A receber pelo parceiro').closest('[data-slot="current-balance"]')!
          .textContent,
      ).toMatch(/42,00/),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockNotify.success).toHaveBeenCalledWith('Ajuste lançado', expect.any(String))
  })

  it('a recusa da justificativa mantém o diálogo aberto, traduzida por código', async () => {
    comDados()
    mockAdjust.mockRejectedValue(
      new ApiError({
        message: 'x',
        status: 422,
        responseBody: {
          code: 'ACCOUNT_ADJUSTMENT_NOTE_INVALID',
          message: 'The adjustment note is required and must have between 10 and 500 characters',
        },
      }),
    )
    renderConta()
    const dialogo = await abrirDialogo()

    await userEvent.click(within(dialogo).getByLabelText(/Entrada/))
    await userEvent.type(within(dialogo).getByLabelText('Valor'), '10,00')
    await userEvent.type(
      within(dialogo).getByLabelText('Justificativa'),
      'Uma justificativa válida',
    )
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Lançar ajuste' }))

    const alerta = await within(dialogo).findByRole('alert')
    expect(alerta).toHaveTextContent(/entre 10 e 500 caracteres/)
    // Texto em português, nunca a prosa inglesa do servidor.
    expect(alerta.textContent).not.toContain('The adjustment note')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // O texto digitado continua lá.
    expect(within(dialogo).getByLabelText('Justificativa')).toHaveValue('Uma justificativa válida')
  })

  it('Escape fecha o diálogo sem lançar nada', async () => {
    comDados()
    renderConta()
    await abrirDialogo()

    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(mockAdjust).not.toHaveBeenCalled()
  })
})

describe('PartnerAccount — o export leva o recorte (5.11)', () => {
  it('o PDF é pedido com o período e a direção que estão na tela', async () => {
    comDados()
    renderConta({ url: `/financeiro/parceiros/est-1/conta?period=${PERIODO}&direction=DEBIT` })
    await screen.findByText(/K7M2QX/)

    await userEvent.click(screen.getByRole('button', { name: /pdf/i }))

    await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(1))
    expect(mockExport).toHaveBeenCalledWith(
      'est-1',
      'pdf',
      { period: PERIODO, direction: 'DEBIT', kind: undefined },
      `conta-padaria-sao-joao-${PERIODO}.pdf`,
    )
  })

  it('a planilha leva o filtro de tipo', async () => {
    comDados()
    renderConta({ url: `/financeiro/parceiros/est-1/conta?period=${PERIODO}&kind=STATEMENT_PAID` })
    await screen.findByText(/K7M2QX/)

    await userEvent.click(screen.getByRole('button', { name: /planilha/i }))

    await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(1))
    expect(mockExport.mock.calls[0][1]).toBe('xlsx')
    expect(mockExport.mock.calls[0][2]).toMatchObject({ kind: 'STATEMENT_PAID', period: PERIODO })
  })

  it('o export não leva paginação: o arquivo cobre o recorte inteiro', async () => {
    comDados()
    renderConta()
    await screen.findByText(/K7M2QX/)

    await userEvent.click(screen.getByRole('button', { name: /pdf/i }))

    await waitFor(() => expect(mockExport).toHaveBeenCalled())
    const recorte = mockExport.mock.calls[0][2] as Record<string, unknown>
    expect(recorte).not.toHaveProperty('limit')
    expect(recorte).not.toHaveProperty('offset')
  })

  it('um export por vez: enquanto gera, os dois botões travam e um segundo clique não pede outro', async () => {
    comDados()
    let terminar!: () => void
    mockExport.mockImplementationOnce(() => new Promise<void>((resolve) => (terminar = resolve)))
    renderConta()
    await screen.findByText(/K7M2QX/)

    await userEvent.click(screen.getByRole('button', { name: /pdf/i }))

    expect(await screen.findByRole('button', { name: /gerando/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /planilha/i })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /gerando/i }))
    fireEvent.click(screen.getByRole('button', { name: /planilha/i }))
    expect(mockExport).toHaveBeenCalledTimes(1)

    terminar()
    await waitFor(() => expect(screen.getByRole('button', { name: /pdf/i })).toBeEnabled())
  })

  it('o teto de linhas do export é dito em português, com orientação', async () => {
    comDados()
    mockExport.mockRejectedValueOnce(
      new ApiError({
        message: 'x',
        status: 422,
        responseBody: {
          code: 'ACCOUNT_EXPORT_ROW_LIMIT_EXCEEDED',
          message: 'The recorte has 25000 entries, above the export’s limit of 20000',
        },
      }),
    )
    renderConta()
    await screen.findByText(/K7M2QX/)

    await userEvent.click(screen.getByRole('button', { name: /pdf/i }))

    await waitFor(() => expect(mockNotify.error).toHaveBeenCalled())
    const [, mensagem] = mockNotify.error.mock.calls[0]
    expect(mensagem).toMatch(/Estreite o período/)
    expect(String(mensagem)).not.toContain('The recorte')
  })

  it('o limite de downloads avisa quanto esperar, e não a falha genérica (PP-325)', async () => {
    comDados()
    mockExport.mockRejectedValueOnce(
      new ApiError({
        message: 'x',
        status: 429,
        retryAfterSeconds: 45,
        responseBody: { statusCode: 429, message: 'Rate limit exceeded.' },
      }),
    )
    renderConta()
    await screen.findByText(/K7M2QX/)

    await userEvent.click(screen.getByRole('button', { name: /planilha/i }))

    await waitFor(() => expect(mockNotify.error).toHaveBeenCalled())
    const [, mensagem] = mockNotify.error.mock.calls[0]
    expect(mensagem).toBe('Muitos downloads em sequência. Aguarde 45 segundos e tente de novo.')
  })

  it('o limite sem tempo na resposta dá o mesmo aviso, com a espera padrão — no PDF também', async () => {
    // O orçamento é o MESMO das outras exportações: quem o esgotou no extrato
    // detalhado encontra aqui a recusa, e ela tem de ser dita do mesmo jeito.
    comDados()
    mockExport.mockRejectedValueOnce(
      new ApiError({
        message: 'x',
        status: 429,
        responseBody: { statusCode: 429, message: 'Rate limit exceeded.' },
      }),
    )
    renderConta()
    await screen.findByText(/K7M2QX/)

    await userEvent.click(screen.getByRole('button', { name: /pdf/i }))

    await waitFor(() => expect(mockNotify.error).toHaveBeenCalled())
    const [, mensagem] = mockNotify.error.mock.calls[0]
    expect(mensagem).toBe('Muitos downloads em sequência. Aguarde alguns minutos e tente de novo.')
    expect(String(mensagem)).not.toMatch(/Rate limit|Não foi possível gerar/)
  })

  it('outra falha de download continua com a mensagem de falha, não a de limite', async () => {
    comDados()
    mockExport.mockRejectedValueOnce(
      new ApiError({
        message: 'x',
        status: 418,
        responseBody: { statusCode: 418, message: 'Unexpected failure.' },
      }),
    )
    renderConta()
    await screen.findByText(/K7M2QX/)

    await userEvent.click(screen.getByRole('button', { name: /planilha/i }))

    await waitFor(() => expect(mockNotify.error).toHaveBeenCalled())
    const [, mensagem] = mockNotify.error.mock.calls[0]
    expect(mensagem).toBe('Não foi possível gerar a conta do parceiro.')
    expect(String(mensagem)).not.toMatch(/Muitos downloads/)
  })
})

describe('PartnerAccount — carregando, vazio e erro (5.13)', () => {
  it('mostra o esqueleto enquanto carrega', () => {
    mockSummary.mockReturnValue(new Promise(() => {}))
    mockEntries.mockReturnValue(new Promise(() => {}))
    renderConta()

    expect(document.querySelector('[data-slot="summary-skeleton"]')).not.toBeNull()
    expect(document.querySelectorAll('[data-slot="skeleton-row"]').length).toBeGreaterThan(0)
  })

  it('um período sem lançamentos diz isso, e não é um erro', async () => {
    mockSummary.mockResolvedValue(
      summary({
        currentBalanceCents: 0,
        openingBalanceCents: 0,
        creditsCents: 0,
        debitsCents: 0,
        closingBalanceCents: 0,
        creditCount: 0,
        debitCount: 0,
      }),
    )
    mockEntries.mockResolvedValue(page([]))
    renderConta()

    expect(await screen.findByText('Nenhum lançamento neste período.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('um recorte filtrado sem linhas diz que é por causa dos filtros', async () => {
    mockSummary.mockResolvedValue(summary())
    mockEntries.mockResolvedValue(page([]))
    renderConta({ url: `/financeiro/parceiros/est-1/conta?period=${PERIODO}&direction=DEBIT` })

    expect(
      await screen.findByText('Nenhum lançamento neste período com esses filtros.'),
    ).toBeInTheDocument()
  })

  it('um parceiro fora do vínculo é dito como tal, e não como uma falha genérica', async () => {
    mockSummary.mockRejectedValue(
      new ApiError({
        message: 'x',
        status: 403,
        responseBody: {
          code: 'FORBIDDEN_ESTABLISHMENT',
          message: 'An establishment-scoped account may only read the account of its own',
        },
      }),
    )
    mockEntries.mockRejectedValue(
      new ApiError({
        message: 'x',
        status: 403,
        responseBody: { code: 'FORBIDDEN_ESTABLISHMENT', message: 'x' },
      }),
    )
    renderConta()

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent(/fora do seu vínculo/i)
    expect(alerta.textContent).not.toContain('establishment-scoped')
    expect(screen.queryByText('A receber pelo parceiro')).not.toBeInTheDocument()
  })

  it('um parceiro que não existe (404) é dito como tal', async () => {
    mockSummary.mockRejectedValue(new ApiError({ message: 'x', status: 404 }))
    mockEntries.mockRejectedValue(new ApiError({ message: 'x', status: 404 }))
    renderConta()

    expect(await screen.findByRole('alert')).toHaveTextContent(/não foi encontrado/i)
  })

  it('uma falha sem código cai na frase da operação, nunca no texto cru da API', async () => {
    mockSummary.mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 500', status: 500 }),
    )
    mockEntries.mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 500', status: 500 }),
    )
    renderConta()

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('Não foi possível carregar a conta do parceiro.')
    expect(alerta.textContent).not.toContain('status 500')
  })

  it('"tentar novamente" pede a conta de novo', async () => {
    mockSummary.mockRejectedValueOnce(new ApiError({ message: 'x', status: 500 }))
    mockEntries.mockRejectedValueOnce(new ApiError({ message: 'x', status: 500 }))
    renderConta()
    await screen.findByRole('alert')
    mockSummary.mockResolvedValue(summary())
    mockEntries.mockResolvedValue(page(LINHAS))

    await userEvent.click(screen.getByRole('button', { name: /tentar novamente/i }))

    expect(await screen.findByText(/K7M2QX/)).toBeInTheDocument()
  })
})

describe('PartnerAccount — "Voltar", pela origem de quem trouxe o operador', () => {
  it('sem origem no `state` (link direto, aba nova), volta para o fechamento mensal', async () => {
    comDados()
    renderConta()

    const voltar = await screen.findByRole('link', { name: /voltar ao fechamento mensal/i })
    expect(voltar).toHaveAttribute('href', '/financeiro/fechamento')
  })

  it('com origem no `state`, volta para onde o operador estava — não para o fechamento', async () => {
    comDados()
    renderWithProviders(
      <Routes>
        <Route element={<RequirePermission requirement="canReviewStatements" />}>
          <Route path="/financeiro/parceiros/:partnerId/conta" element={<PartnerAccount />} />
        </Route>
      </Routes>,
      {
        user: REVISOR,
        initialEntries: [
          {
            pathname: `/financeiro/parceiros/est-1/conta`,
            search: `?period=${PERIODO}`,
            state: { backTo: '/partners/est-1', backLabel: 'Voltar para o parceiro' },
          },
        ],
      },
    )

    const voltar = await screen.findByRole('link', { name: /voltar para o parceiro/i })
    expect(voltar).toHaveAttribute('href', '/partners/est-1')
  })
})

describe('PartnerAccount — sem permissão que exponha totais (5.14)', () => {
  /** A resposta de quem não tem flag monetária: as contagens, e NENHUMA chave de valor. */
  const semValores = (): AccountSummary => ({
    establishmentId: 'est-1',
    period: PERIODO,
    asOf: '2026-06-30T15:00:00.000Z',
    creditCount: 3,
    debitCount: 1,
    quantitativeCount: 1,
  })

  const linhasSemSaldo = () =>
    LINHAS.map((l) => {
      const semSaldo: Partial<AccountEntry> = { ...l }
      delete semSaldo.balanceAfterCents
      return semSaldo as AccountEntry
    })

  it('a tabela e as contagens aparecem, e os valores não', async () => {
    mockSummary.mockResolvedValue(semValores())
    mockEntries.mockResolvedValue(page(linhasSemSaldo()))
    renderConta()

    // A tabela funciona: as linhas, com a descrição e a direção.
    expect(await screen.findByText('Consumo de voucher — K7M2QX · Maria Silva')).toBeInTheDocument()
    // As contagens estão lá…
    const resumo = document.querySelector('[data-slot="period-summary"]') as HTMLElement
    expect(resumo.textContent).toContain('3 lançamento(s)')
    expect(resumo.textContent).toContain('1 lançamento(s)')
    // "Cortesia" em toda a web (decisão do dono, 31/10).
    expect(
      screen.getByText('1 cortesia neste período, contada à parte e sem valor.'),
    ).toBeInTheDocument()
    // …e nenhum valor, em lugar nenhum da tela.
    expect(document.body.textContent).not.toMatch(/R\$/)
    expect(screen.queryByText('A receber pelo parceiro')).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Valor' })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Saldo após' })).not.toBeInTheDocument()
  })

  it('a ausência não vira zero: nenhum "R$ 0,00" aparece no lugar do valor que faltou', async () => {
    mockSummary.mockResolvedValue(semValores())
    mockEntries.mockResolvedValue(page(linhasSemSaldo()))
    renderConta()
    await screen.findByText(/K7M2QX/)

    expect(document.body.textContent).not.toMatch(/0,00/)
  })
})

describe('PartnerAccount — central recortada por empresa/sala (PP-831/PP-842)', () => {
  /**
   * A resposta da central recortada COM permissão monetária: `scoped: true`, as
   * somas do período, e NENHUM dos três saldos (são da conta inteira).
   */
  const recortada = (): AccountSummary => ({
    establishmentId: 'est-1',
    period: PERIODO,
    asOf: '2026-06-30T15:00:00.000Z',
    scoped: true,
    creditsCents: 5000,
    debitsCents: 0,
    creditCount: 1,
    debitCount: 0,
    quantitativeCount: 0,
  })

  /** As linhas da recortada: só consumos do recorte, e sem `balanceAfterCents`. */
  const linhasRecortadas = (): AccountEntry[] => {
    const semSaldo: Partial<AccountEntry> = { ...entry({ id: 'e1' }) }
    delete semSaldo.balanceAfterCents
    return [semSaldo as AccountEntry]
  }

  const comRecorte = () => {
    mockSummary.mockResolvedValue(recortada())
    mockEntries.mockResolvedValue(page(linhasRecortadas()))
  }

  it('vê o valor de cada linha, mas não a coluna de saldo', async () => {
    comRecorte()
    renderConta()

    const linha = (await screen.findByText(/K7M2QX/)).closest('tr')!
    const cabecalhos = screen.getAllByRole('columnheader').map((th) => th.textContent?.trim())
    expect(cabecalhos).toEqual(['Data', 'Descrição', 'Tipo', 'Valor'])
    const celulas = within(linha)
      .getAllByRole('cell')
      .map((td) => td.textContent?.replace(/\s+/g, ' ').trim())
    expect(celulas).toHaveLength(4)
    expect(celulas[3]).toMatch(/^\+R\$ 50,00$/)
  })

  it('não vê nenhum cartão de saldo; as entradas e saídas do período continuam', async () => {
    comRecorte()
    renderConta()
    await screen.findByText(/K7M2QX/)

    expect(document.querySelector('[data-slot="current-balance"]')).not.toBeInTheDocument()
    expect(screen.queryByText('Saldo inicial')).not.toBeInTheDocument()
    expect(screen.queryByText('Saldo final')).not.toBeInTheDocument()
    expect(screen.queryByText('A receber pelo parceiro')).not.toBeInTheDocument()
    const resumo = document.querySelector('[data-slot="period-summary"]') as HTMLElement
    expect(within(resumo).getByText('Entradas')).toBeInTheDocument()
    expect(resumo.textContent).toMatch(/50,00/)
    // O subtítulo não promete o saldo que ela não vê.
    expect(screen.queryByText(/com o saldo depois dela/)).not.toBeInTheDocument()
  })

  it('não vê "Lançar ajuste"', async () => {
    comRecorte()
    renderConta()
    await screen.findByText(/K7M2QX/)

    expect(screen.queryByRole('button', { name: /lançar ajuste/i })).not.toBeInTheDocument()
  })

  it('vê o aviso de visão parcial', async () => {
    comRecorte()
    renderConta()

    const aviso = await screen.findByRole('note')
    expect(aviso).toHaveTextContent(/visão parcial/i)
    expect(aviso).toHaveTextContent(/empresas e salas do seu acesso/)
    expect(aviso).toHaveTextContent(/sem o saldo da conta inteira/)
  })

  it('recortada sem permissão monetária: nenhum valor, nenhum ajuste, e o aviso', async () => {
    mockSummary.mockResolvedValue({
      establishmentId: 'est-1',
      period: PERIODO,
      asOf: '2026-06-30T15:00:00.000Z',
      scoped: true,
      creditCount: 1,
      debitCount: 0,
      quantitativeCount: 0,
    })
    mockEntries.mockResolvedValue(page(linhasRecortadas()))
    renderConta()
    await screen.findByText(/K7M2QX/)

    expect(document.body.textContent).not.toMatch(/R\$/)
    const cabecalhos = screen.getAllByRole('columnheader').map((th) => th.textContent?.trim())
    expect(cabecalhos).toEqual(['Data', 'Descrição', 'Tipo'])
    expect(screen.queryByRole('button', { name: /lançar ajuste/i })).not.toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(/visão parcial/i)
  })

  it.each([
    ['ausente (Pagana, parceiro, API anterior)', undefined],
    ['false (central de tenant inteiro)', false],
  ])(
    'com `scoped` %s, a tela é a de sempre: saldo, "Saldo após", ajuste e nenhum aviso',
    async (_rotulo, scoped) => {
      mockSummary.mockResolvedValue(summary(scoped === undefined ? {} : { scoped }))
      mockEntries.mockResolvedValue(page(LINHAS))
      renderConta()
      await screen.findByText(/K7M2QX/)

      const cabecalhos = screen.getAllByRole('columnheader').map((th) => th.textContent?.trim())
      expect(cabecalhos).toEqual(['Data', 'Descrição', 'Tipo', 'Valor', 'Saldo após'])
      expect(screen.getByText('A receber pelo parceiro')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /lançar ajuste/i })).toBeInTheDocument()
      expect(screen.queryByRole('note')).not.toBeInTheDocument()
      expect(screen.getByText(/com o saldo depois dela/)).toBeInTheDocument()
    },
  )

  it('"Lançar ajuste" só aparece depois que o resumo confirma a conta inteira', async () => {
    mockSummary.mockReturnValue(new Promise(() => {}))
    mockEntries.mockResolvedValue(page(LINHAS))
    renderConta()
    await screen.findByText(/K7M2QX/)

    expect(screen.queryByRole('button', { name: /lançar ajuste/i })).not.toBeInTheDocument()
  })

  it('com o resumo em erro, "Lançar ajuste" não é oferecido', async () => {
    mockSummary.mockRejectedValue(new ApiError({ message: 'x', status: 500 }))
    mockEntries.mockResolvedValue(page(LINHAS))
    renderConta()
    await screen.findByRole('alert')

    expect(screen.queryByRole('button', { name: /lançar ajuste/i })).not.toBeInTheDocument()
  })

  it('trocar o mês não devolve o ajuste, o saldo nem tira o aviso enquanto o resumo novo carrega', async () => {
    comRecorte()
    renderConta()
    await screen.findByRole('note')

    mockSummary.mockReturnValue(new Promise(() => {}))
    fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2026-05' } })
    await waitFor(() =>
      expect(mockSummary).toHaveBeenLastCalledWith('est-1', { period: '2026-05' }),
    )

    expect(screen.queryByRole('button', { name: /lançar ajuste/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Saldo após' })).not.toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(/visão parcial/i)
    // Os números do mês anterior não ficam na tela como se fossem do novo.
    expect(document.querySelector('[data-slot="summary-skeleton"]')).not.toBeNull()
  })

  it('o filtro de tipo da recortada só oferece o que ela pode ver', async () => {
    comRecorte()
    renderConta()
    await screen.findByRole('note')

    const opcoes = within(screen.getByLabelText('Tipo'))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(opcoes).toEqual([
      'Todos',
      'Consumo de voucher',
      'Estorno de consumo',
      'Pagamento de extrato',
    ])
  })

  it('o tipo que já está no endereço continua entre as opções da recortada', async () => {
    comRecorte()
    renderConta({
      url: `/financeiro/parceiros/est-1/conta?period=${PERIODO}&kind=MANUAL_ADJUSTMENT`,
    })
    await screen.findByRole('note')

    expect(screen.getByLabelText('Tipo')).toHaveValue('MANUAL_ADJUSTMENT')
  })

  it('um tipo fora do recorte, sem linhas, diz que não aparece na visão parcial — não que não houve', async () => {
    mockSummary.mockResolvedValue(recortada())
    mockEntries.mockResolvedValue(page([]))
    renderConta({
      url: `/financeiro/parceiros/est-1/conta?period=${PERIODO}&kind=MANUAL_ADJUSTMENT`,
    })

    expect(
      await screen.findByText('Este tipo de lançamento não aparece na sua visão parcial da conta.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Nenhum lançamento neste período/)).not.toBeInTheDocument()
  })

  it('um tipo que não existe na URL não é tratado como "fora do recorte"', async () => {
    mockSummary.mockResolvedValue(recortada())
    mockEntries.mockResolvedValue(page([]))
    renderConta({ url: `/financeiro/parceiros/est-1/conta?period=${PERIODO}&kind=FOO` })

    expect(
      await screen.findByText('Nenhum lançamento neste período com esses filtros.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/visão parcial da conta/)).not.toBeInTheDocument()
  })

  it('um tipo do recorte, sem linhas, segue com a frase dos filtros', async () => {
    mockSummary.mockResolvedValue(recortada())
    mockEntries.mockResolvedValue(page([]))
    renderConta({
      url: `/financeiro/parceiros/est-1/conta?period=${PERIODO}&kind=STATEMENT_PAID`,
    })

    expect(
      await screen.findByText('Nenhum lançamento neste período com esses filtros.'),
    ).toBeInTheDocument()
  })

  it('fora do recorte, o filtro de tipo oferece todos os tipos', async () => {
    comDados()
    renderConta()
    await screen.findByText('A receber pelo parceiro')

    expect(within(screen.getByLabelText('Tipo')).getAllByRole('option')).toHaveLength(7)
  })

  it('o 403 SCOPED_ACCOUNT_CANNOT_ADJUST é dito em português no diálogo, nunca o texto cru', async () => {
    // O resumo em cache dizia conta inteira; o acesso mudou na sessão e a API recusa.
    comDados()
    mockAdjust.mockRejectedValue(
      new ApiError({
        message: 'x',
        status: 403,
        responseBody: {
          code: 'SCOPED_ACCOUNT_CANNOT_ADJUST',
          message:
            'A company/sales-unit scoped account cannot post a manual adjustment: it moves the balance of the whole partner account',
        },
      }),
    )
    renderConta()
    await screen.findByText(/K7M2QX/)
    await userEvent.click(screen.getByRole('button', { name: /lançar ajuste/i }))
    const dialogo = await screen.findByRole('dialog', { name: /lançar ajuste na conta/i })

    await userEvent.click(within(dialogo).getByLabelText(/Entrada/))
    await userEvent.type(within(dialogo).getByLabelText('Valor'), '10,00')
    await userEvent.type(
      within(dialogo).getByLabelText('Justificativa'),
      'Uma justificativa válida',
    )
    mockSummary.mockResolvedValue(recortada())
    const chamadasAntes = mockSummary.mock.calls.length
    const entradasAntes = mockEntries.mock.calls.length
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Lançar ajuste' }))

    const alerta = await within(dialogo).findByRole('alert')
    expect(alerta).toHaveTextContent(/recortado por empresa ou sala/)
    expect(alerta).toHaveTextContent(/saldo da conta inteira/)
    expect(alerta.textContent).not.toContain('scoped account')
    // Não é a frase genérica do 403 sem código.
    expect(alerta.textContent).not.toContain('Seu perfil não pode lançar ajuste')

    // E o resumo é relido: agora recortado, a página tira o ajuste do cabeçalho.
    await waitFor(() => expect(mockSummary.mock.calls.length).toBeGreaterThan(chamadasAntes))
    await waitFor(() =>
      expect(
        screen
          .queryAllByRole('button', { name: /lançar ajuste/i })
          .filter((b) => !dialogo.contains(b)),
      ).toHaveLength(0),
    )
    expect(screen.getByRole('note')).toHaveTextContent(/visão parcial/i)
    // O diálogo fica aberto com a explicação, mas travado: repetir só repetiria o 403.
    expect(within(dialogo).getByRole('button', { name: 'Lançar ajuste' })).toBeDisabled()
    expect(mockAdjust).toHaveBeenCalledTimes(1)
    // O acesso mudou: as linhas em cache (da conta inteira) também são relidas.
    await waitFor(() => expect(mockEntries.mock.calls.length).toBeGreaterThan(entradasAntes))
  })

  it('depois da recusa por recorte, um mês já visitado não volta com o resumo antigo', async () => {
    comDados()
    mockAdjust.mockRejectedValue(
      new ApiError({
        message: 'x',
        status: 403,
        responseBody: { code: 'SCOPED_ACCOUNT_CANNOT_ADJUST', message: 'scoped' },
      }),
    )
    renderConta()
    await screen.findByText('A receber pelo parceiro')
    // Visita outro mês e volta: os dois resumos (conta inteira) ficam em cache.
    fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2026-05' } })
    await waitFor(() =>
      expect(mockSummary).toHaveBeenLastCalledWith('est-1', { period: '2026-05' }),
    )
    await screen.findByText('A receber pelo parceiro')
    fireEvent.change(screen.getByLabelText('Mês'), { target: { value: PERIODO } })
    await screen.findByText('A receber pelo parceiro')

    await userEvent.click(screen.getByRole('button', { name: /lançar ajuste/i }))
    const dialogo = await screen.findByRole('dialog', { name: /lançar ajuste na conta/i })
    await userEvent.click(within(dialogo).getByLabelText(/Entrada/))
    await userEvent.type(within(dialogo).getByLabelText('Valor'), '10,00')
    await userEvent.type(
      within(dialogo).getByLabelText('Justificativa'),
      'Uma justificativa válida',
    )
    // Daqui em diante a API responde recortado; o mês 2026-05 nem chega a responder.
    mockSummary.mockImplementation((_id, params) =>
      params?.period === '2026-05' ? new Promise(() => {}) : Promise.resolve(recortada()),
    )
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Lançar ajuste' }))
    await within(dialogo).findByRole('alert')
    await screen.findByRole('note')
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))

    fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2026-05' } })
    await waitFor(() =>
      expect(mockSummary).toHaveBeenLastCalledWith('est-1', { period: '2026-05' }),
    )

    expect(screen.queryByText('A receber pelo parceiro')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /lançar ajuste/i })).not.toBeInTheDocument()
  })

  it('um tipo com nome de propriedade herdada (`constructor`) não é "fora do recorte"', async () => {
    mockSummary.mockResolvedValue(recortada())
    mockEntries.mockResolvedValue(page([]))
    renderConta({ url: `/financeiro/parceiros/est-1/conta?period=${PERIODO}&kind=constructor` })

    expect(
      await screen.findByText('Nenhum lançamento neste período com esses filtros.'),
    ).toBeInTheDocument()
  })

  it('trocar de parceiro não herda o resumo (nem o ajuste) do parceiro anterior', async () => {
    // O inverso do perigo também vale: aqui est-1 é de conta inteira (com ajuste),
    // e o resumo de est-2 não chega. Nada de est-1 pode valer para est-2.
    comDados()
    renderWithProviders(
      <>
        <Routes>
          <Route path="/financeiro/parceiros/:partnerId/conta" element={<PartnerAccount />} />
        </Routes>
        <Link to={`/financeiro/parceiros/est-2/conta?period=${PERIODO}`}>ir para est-2</Link>
      </>,
      { user: REVISOR, initialEntries: [`/financeiro/parceiros/est-1/conta?period=${PERIODO}`] },
    )
    await screen.findByText('A receber pelo parceiro')
    expect(screen.getByRole('button', { name: /lançar ajuste/i })).toBeInTheDocument()

    mockSummary.mockImplementation((id) =>
      id === 'est-2' ? new Promise(() => {}) : Promise.resolve(summary()),
    )
    await userEvent.click(screen.getByRole('link', { name: 'ir para est-2' }))
    await waitFor(() => expect(mockSummary).toHaveBeenLastCalledWith('est-2', { period: PERIODO }))

    expect(screen.queryByRole('button', { name: /lançar ajuste/i })).not.toBeInTheDocument()
    expect(screen.queryByText('A receber pelo parceiro')).not.toBeInTheDocument()
  })
})
