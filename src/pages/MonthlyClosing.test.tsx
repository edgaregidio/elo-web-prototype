import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MutationCache, QueryClient } from '@tanstack/react-query'
import { Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestQueryClient, paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { MonthlyClosing } from './MonthlyClosing'
import { RequirePermission } from '../routes'
import { SidebarLeft } from '../components/@core/SidebarLeft'
import { WorkContextProvider } from '../features/context/WorkContextProvider'
import {
  attachStatementDocument,
  getStatementDetail,
  listStatements,
  transitionStatement,
  transitionStatementsBatch,
} from '../features/statements/api/statements-api'
import type {
  BatchTransitionResult,
  StatementDetail,
  StatementListItem,
} from '../features/statements/types/statement.types'
import { ApiError } from '../lib/api/api-error'
import { queryKeys } from '../lib/query/query-keys'
import { STATEMENT_BATCH_LIMIT } from '../features/statements/monthly-closing'
import { STATEMENT_REJECTION_REASON_MAX_LENGTH } from '../features/statements/rejection-reason'
import { presignUpload, uploadFileToPresignedUrl } from '../features/uploads/api/uploads-api'


vi.mock('../features/statements/api/statements-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/statements/api/statements-api')>()
  return {
    ...actual,
    listStatements: vi.fn(),
    getStatementDetail: vi.fn(),
    transitionStatementsBatch: vi.fn(),
    attachStatementDocument: vi.fn(),
    transitionStatement: vi.fn(),
  }
})

vi.mock('../features/uploads/api/uploads-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/uploads/api/uploads-api')>()
  return {
    ...actual,
    presignUpload: vi.fn(),
    uploadFileToPresignedUrl: vi.fn(),
  }
})

// Para o Combobox de parceiro: resolver um `?establishment=` da URL (sem ir à
// rede de verdade) e oferecer uma opção para quem abre o picker e busca.
vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() =>
    Promise.resolve({
      items: [{ id: 'est-a', name: 'Parceiro a', city: 'Goiânia' }],
      total: 1,
      limit: 20,
      offset: 0,
    }),
  ),
  getEstablishment: vi.fn(() =>
    Promise.resolve({ id: 'est-a', name: 'Parceiro a', city: 'Goiânia' }),
  ),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const mockList = vi.mocked(listStatements)
const mockDetail = vi.mocked(getStatementDetail)
const mockBatch = vi.mocked(transitionStatementsBatch)

/** Quem revisa extratos — a mesma flag que a rota de lote da API exige. */
const COM_FLAG = paganaUser({ permissions: ['canReviewStatements'] })
const SEM_FLAG = paganaUser({ permissions: ['canReadQrCodeAndCode'] })
/** Revisa extratos E vê o extrato detalhado (o Financeiro do seed). */
const COM_EXTRATO = paganaUser({
  permissions: ['canReviewStatements', 'canViewDetailedStatement'],
})

function statement(
  overrides: Partial<StatementListItem> & Pick<StatementListItem, 'id'>,
): StatementListItem {
  return {
    establishment: { id: `est-${overrides.id}`, name: `Parceiro ${overrides.id}`, city: 'Goiânia' },
    period: '2026-08',
    status: 'IN_REVIEW',
    consumedCount: 3,
    exceptionsApprovedCount: 0,
    totalDueCents: 10_000,
    statusChangedAt: '2026-09-01T12:00:00.000Z',
    hasAttachment: true,
    billedTo: { companyId: 'co-1', name: 'GAV SPE', cnpj: '11222333000181' },
    billedToSource: 'ESTABLISHMENT',
    ...overrides,
  }
}

function page(items: StatementListItem[]) {
  return { items, total: items.length, limit: 200, offset: 0 }
}

/**
 * O `GET /statements/{id}` que o painel de NF busca ao abrir — nunca a linha
 * da lista (ver `nfDetailQuery` em `MonthlyClosing`). Precisa de valores
 * próprios por teste porque `vi.clearAllMocks()` no `afterEach` limpa as
 * CHAMADAS do mock, não o `mockResolvedValue` da vez anterior — sem um valor
 * explícito aqui, um teste herdaria o detalhe do teste anterior.
 */
function detail(
  overrides: Partial<StatementDetail> & Pick<StatementDetail, 'id'>,
): StatementDetail {
  return {
    period: '2026-08',
    status: 'IN_REVIEW',
    consumedCount: 3,
    consumedTotalCents: 10_000,
    exceptionsApprovedCount: 0,
    exceptionsTotalCents: 0,
    totalDueCents: 10_000,
    attachment: null,
    statusChangedAt: '2026-09-01T12:00:00.000Z',
    ...overrides,
  }
}

function result(items: BatchTransitionResult['items']): BatchTransitionResult {
  const applied = items.filter((i) => i.outcome === 'APPLIED').length
  return { items, applied, refused: items.length - applied }
}

function renderScreen(
  entry = '/financeiro/fechamento?period=2026-08',
  user = COM_FLAG,
  queryClient?: QueryClient,
) {
  return renderWithProviders(
    <Routes>
      <Route element={<RequirePermission requirement="canReviewStatements" />}>
        <Route path="/financeiro/fechamento" element={<MonthlyClosing />} />
      </Route>
      <Route path="/" element={<div>fora do fechamento</div>} />
    </Routes>,
    { user, initialEntries: [entry], queryClient },
  )
}

/**
 * O elemento marcado com `data-slot`, a convenção deste repo para ancorar um
 * teste num nó que não tem papel nem texto próprios (ver `DetailedStatement`).
 */
function slot(name: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-slot="${name}"]`)
  if (!el) throw new Error(`Nenhum elemento com data-slot="${name}"`)
  return el
}

function slots(name: string): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-slot="${name}"]`))
}

/** Espera o `data-slot` aparecer — a versão assíncrona de `slot`. */
async function findSlot(name: string): Promise<HTMLElement> {
  return waitFor(() => slot(name))
}

/** Marca a caixa de um parceiro pelo rótulo acessível da linha. */
async function select(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole('checkbox', { name: `Selecionar ${name}` }))
}

beforeEach(() => {
  mockList.mockResolvedValue(page([]))
  mockBatch.mockResolvedValue(result([]))
})

afterEach(() => {
  // Incondicional, e não num `finally` do teste que instala o relógio falso:
  // um teste que estoura por tempo abandona o corpo antes do `finally` e
  // deixaria o relógio parado para o arquivo inteiro.
  vi.useRealTimers()
  vi.clearAllMocks()
  // `clearAllMocks` não desfaz um `mockResolvedValue` anterior — sem isto, o
  // detalhe de um teste do painel de NF "vaza" pro próximo que abre o painel
  // mas não configura o seu próprio.
  mockDetail.mockReset()
})

describe('MonthlyClosing — gate de permissão (3.1, 3.2)', () => {
  it('com a flag de revisão, a rota abre a tela', async () => {
    renderScreen()
    expect(await screen.findByRole('heading', { name: /fechamento mensal/i })).toBeInTheDocument()
  })

  it('sem a flag, a tela não renderiza e a rota redireciona para fora', async () => {
    renderScreen('/financeiro/fechamento', SEM_FLAG)

    expect(await screen.findByText('fora do fechamento')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /fechamento mensal/i })).not.toBeInTheDocument()
    // E não chegou a pedir nada: o gate é anterior à tela, não um erro dela.
    expect(mockList).not.toHaveBeenCalled()
  })

  it('o item de menu some para quem não tem a flag', async () => {
    const user = userEvent.setup()
    const props = {
      isOpen: true,
      isRetracted: false,
      toggleMobile: () => {},
      toggleRetract: () => {},
    }

    const withFlag = renderWithProviders(
      <WorkContextProvider>
        <SidebarLeft {...props} />
      </WorkContextProvider>,
      { user: COM_FLAG },
    )
    // "Fechamento Mensal" mora dentro do grupo "Financeiro", que começa
    // fechado (nenhuma rota do grupo está ativa nesta tela isolada).
    await user.click(screen.getByRole('button', { name: /Financeiro/ }))
    expect(screen.getByText('Fechamento Mensal')).toBeInTheDocument()
    withFlag.unmount()

    renderWithProviders(
      <WorkContextProvider>
        <SidebarLeft {...props} />
      </WorkContextProvider>,
      { user: SEM_FLAG },
    )
    expect(screen.queryByRole('button', { name: /Financeiro/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Fechamento Mensal')).not.toBeInTheDocument()
  })
})

describe('MonthlyClosing — o mês (3.3)', () => {
  it('sem mês no endereço, abre no mês anterior ao corrente', async () => {
    // `toFake: ['Date']` e não o conjunto inteiro: com `setTimeout` congelado,
    // o `waitFor` da Testing Library nunca avança e o teste estoura por
    // tempo — e, quando estoura, o `useRealTimers` do `finally` não roda e o
    // relógio falso vaza para todos os testes seguintes do arquivo.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 7, 15))

    renderScreen('/financeiro/fechamento')

    await waitFor(() => expect(mockList).toHaveBeenCalled())
    expect(mockList.mock.calls[0][0]).toMatchObject({ period: '2026-07' })
  })

  it('reabrir com um mês no endereço reproduz aquele mês', async () => {
    renderScreen('/financeiro/fechamento?period=2026-03')

    await waitFor(() => expect(mockList).toHaveBeenCalled())
    expect(mockList.mock.calls[0][0]).toMatchObject({ period: '2026-03' })
    expect(await screen.findByLabelText('Mês')).toHaveValue('2026-03')
  })

  it('trocar o mês escreve no endereço — é o que faz recarregar preservar', async () => {
    renderScreen()
    const input = await screen.findByLabelText('Mês')

    // `fireEvent.change` e não `user.type`: um `input[type=month]` no jsdom não
    // monta o valor tecla a tecla, então digitar produziria estados
    // intermediários inválidos e nenhum `change` com o mês completo.
    fireEvent.change(input, { target: { value: '2026-05' } })

    await waitFor(() =>
      expect(mockList).toHaveBeenCalledWith(expect.objectContaining({ period: '2026-05' })),
    )
  })
})

describe('MonthlyClosing — filtro de parceiro', () => {
  it('reabrir com um parceiro no endereço reproduz aquele filtro', async () => {
    renderScreen('/financeiro/fechamento?period=2026-08&establishment=est-a')

    await waitFor(() => expect(mockList).toHaveBeenCalled())
    expect(mockList.mock.calls[0][0]).toMatchObject({ establishment: 'est-a' })
    // O Combobox resolve o id da URL para o nome, via `getEstablishment`.
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Todos os parceiros')).toHaveValue('Parceiro a'),
    )
  })

  it('sem parceiro no endereço, a lista não filtra por estabelecimento', async () => {
    renderScreen('/financeiro/fechamento?period=2026-08')

    await waitFor(() => expect(mockList).toHaveBeenCalled())
    expect(mockList.mock.calls[0][0]).toMatchObject({ establishment: undefined })
  })

  it('establishment=undefined no endereço não vira filtro de parceiro (PP-323)', async () => {
    const { getEstablishment } = await import('../features/establishments/api/establishments-api')
    for (const ausente of ['undefined', 'null']) {
      mockList.mockClear()
      const { unmount } = renderScreen(
        `/financeiro/fechamento?period=2026-08&establishment=${ausente}`,
      )

      await waitFor(() => expect(mockList).toHaveBeenCalled())
      expect(mockList.mock.calls[0][0]).toMatchObject({ establishment: undefined })
      expect(getEstablishment).not.toHaveBeenCalledWith(ausente)
      unmount()
    }
  })

  it('escolher um parceiro escreve no endereço e limpa a seleção', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    renderScreen()

    await select(user, 'Parceiro a')
    expect(screen.getByRole('checkbox', { name: 'Selecionar Parceiro a' })).toBeChecked()

    await user.click(screen.getByPlaceholderText('Todos os parceiros'))
    await user.click(await screen.findByRole('option', { name: /Parceiro a/ }))

    await waitFor(() =>
      expect(mockList).toHaveBeenCalledWith(expect.objectContaining({ establishment: 'est-a' })),
    )
    // Troca de recorte: a seleção anterior não sobrevive à lista nova.
    expect(screen.getByRole('checkbox', { name: 'Selecionar Parceiro a' })).not.toBeChecked()
  })
})

describe('MonthlyClosing — resumo por etapa (3.4)', () => {
  beforeEach(() => {
    mockList.mockResolvedValue(
      page([
        statement({ id: 'a', status: 'IN_REVIEW', totalDueCents: 1000 }),
        statement({ id: 'b', status: 'IN_REVIEW', totalDueCents: 2500 }),
        statement({ id: 'c', status: 'PAID', totalDueCents: 700 }),
      ]),
    )
  })

  it('apresenta contagem e valor somado por etapa', async () => {
    renderScreen()

    // Esperar a LINHA, não o botão: os cartões do resumo já existem zerados
    // antes de a lista chegar, então um `findByRole` neles resolve de imediato
    // e o teste leria o estado de carregamento.
    await screen.findByText('Parceiro a')

    const inReview = screen.getByRole('button', { name: /em análise/i })
    expect(within(inReview).getByText('2')).toBeInTheDocument()
    expect(within(inReview).getByText(/35,00/)).toBeInTheDocument()
  })

  it('escolher uma etapa filtra a lista', async () => {
    const user = userEvent.setup()
    renderScreen()

    expect(await screen.findAllByTestId).toBeDefined()
    await waitFor(() => expect(screen.getByText('Parceiro c')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: /pagos/i }))

    await waitFor(() => expect(screen.queryByText('Parceiro a')).not.toBeInTheDocument())
    expect(screen.getByText('Parceiro c')).toBeInTheDocument()
  })
})

describe('MonthlyClosing — seleção e ações (3.5, 3.6)', () => {
  it('habilita a ação quando todos os selecionados estão no status de origem', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' }), statement({ id: 'b' })]))
    renderScreen()

    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeDisabled()

    await select(user, 'Parceiro a')
    await select(user, 'Parceiro b')

    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeEnabled()
  })

  it('a seleção mista desabilita a ação e o motivo fica ao alcance', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(
      page([statement({ id: 'a' }), statement({ id: 'b', status: 'PAID' })]),
    )
    renderScreen()

    await select(user, 'Parceiro a')
    await select(user, 'Parceiro b')

    const approve = screen.getByRole('button', { name: 'Aprovar' })
    expect(approve).toBeDisabled()
    // O motivo está no DOM, não só numa dica que um botão desabilitado nunca
    // chega a mostrar.
    const describedBy = approve.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    expect(document.getElementById(describedBy!)?.textContent).toMatch(/"Pago"/)
  })

  it('impede passar do teto do lote, com aviso, em vez de mandar um pedido recusado', async () => {
    const user = userEvent.setup()
    const { notify } = await import('../components/@core/CustomToast')
    const many = Array.from({ length: STATEMENT_BATCH_LIMIT + 1 }, (_, i) =>
      statement({ id: `s${i}` }),
    )
    mockList.mockResolvedValue(page(many))
    renderScreen()

    await user.click(await screen.findByRole('checkbox', { name: 'Selecionar todos do recorte' }))

    expect(notify.warning).toHaveBeenCalledWith(
      'Limite do lote',
      expect.stringContaining(String(STATEMENT_BATCH_LIMIT)),
    )
    expect(slot('selection-count')).toHaveTextContent('0 selecionado(s)')
  })

  it('trocar de ETAPA limpa a seleção — o lote não pode incluir linhas que saíram da tela', async () => {
    // Filtrar por etapa esconde a linha selecionada sem trocar de mês nem de
    // parceiro. Se a seleção sobrevivesse, o contador mostraria "1
    // selecionado(s)" com a linha fora da tela, e "Aprovar" agiria sobre um
    // extrato que o operador não está vendo.
    const user = userEvent.setup()
    mockList.mockResolvedValue(
      page([statement({ id: 'a' }), statement({ id: 'b', status: 'PAID' })]),
    )
    renderScreen()

    await select(user, 'Parceiro a')
    expect(slot('selection-count')).toHaveTextContent('1 selecionado(s)')

    await user.click(screen.getByRole('button', { name: /pagos/i }))
    await waitFor(() => expect(screen.queryByText('Parceiro a')).not.toBeInTheDocument())
    expect(slot('selection-count')).toHaveTextContent('0 selecionado(s)')

    await user.click(screen.getByRole('button', { name: /pagos/i }))
    expect(await screen.findByRole('checkbox', { name: 'Selecionar Parceiro a' })).not.toBeChecked()
  })

  it('trocar de MÊS limpa a seleção — os ids não existem no novo recorte', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    renderScreen()

    await select(user, 'Parceiro a')
    expect(slot('selection-count')).toHaveTextContent('1 selecionado(s)')

    fireEvent.change(await screen.findByLabelText('Mês'), {
      target: { value: '2026-05' },
    })

    await waitFor(() => expect(slot('selection-count')).toHaveTextContent('0 selecionado(s)'))
  })
})

describe('MonthlyClosing — o modal de aprovação (3.7, 3.8, 3.9, 3.10)', () => {
  async function openApproval(user: ReturnType<typeof userEvent.setup>) {
    await select(user, 'Parceiro a')
    await user.click(screen.getByRole('button', { name: 'Aprovar' }))
    return screen.findByRole('dialog')
  }

  /** As DUAS conferências do checklist — CNPJ e valor, separadas. */
  async function checkChecklist(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
    for (const checkbox of within(dialog).getAllByRole('switch')) {
      await user.click(checkbox)
    }
  }

  it('confirmar só habilita com as DUAS conferências E a senha', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    renderScreen()
    const dialog = await openApproval(user)

    const confirm = within(dialog).getByRole('button', { name: 'Aprovar' })
    expect(confirm).toBeDisabled()

    const [cnpjCheck, valueCheck] = within(dialog).getAllByRole('switch')
    await user.click(cnpjCheck)
    expect(confirm).toBeDisabled()

    await user.type(within(dialog).getByLabelText(/sua senha/i), 'minha-senha')
    // Só o CNPJ marcado — falta o valor — e ainda assim desabilitado: uma
    // conferência não substitui a outra.
    expect(confirm).toBeDisabled()

    await user.click(valueCheck)
    expect(confirm).toBeEnabled()
  })

  it('apresenta os extratos, o total e o aviso de que não tem volta', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a', totalDueCents: 12_345 })]))
    renderScreen()
    const dialog = await openApproval(user)

    // Duas vezes: o total do cabeçalho e o valor da única linha conferida.
    expect(within(dialog).getAllByText(/123,45/)).toHaveLength(2)
    // Regex: o CNPJ divide o mesmo elemento com o valor, então a comparação
    // exata por `textContent` não casa.
    expect(within(dialog).getByText(/11\.222\.333\/0001-81/)).toBeInTheDocument()
    // O que a aprovação faz, pelo termo do glossário — nunca pelo nome da
    // integração de pagamento, que pode trocar sem a tela mudar (PP-336).
    expect(slot('irreversible-warning')).toHaveTextContent(
      'A aprovação envia o extrato para pagamento e não pode ser desfeita.',
    )
    expect(slot('irreversible-warning')).not.toHaveTextContent(/zeev|uau/i)
  })

  it('um extrato sem CNPJ de faturamento é sinalizado e impede a confirmação', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a', billedTo: null })]))
    renderScreen()
    const dialog = await openApproval(user)

    expect(slot('approval-blocked')).toHaveTextContent(/sem CNPJ de faturamento/i)

    await checkChecklist(user, dialog)
    await user.type(within(dialog).getByLabelText(/sua senha/i), 'minha-senha')
    // Os dois passos feitos e ainda assim impedido: o bloqueio é do extrato,
    // não da conferência.
    expect(within(dialog).getByRole('button', { name: 'Aprovar' })).toBeDisabled()
  })

  it('um extrato sem nota fiscal é sinalizado na linha e impede a confirmação', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a', hasAttachment: false })]))
    renderScreen()

    expect(await findSlot('row-blocker')).toHaveTextContent(/sem nota fiscal/i)

    await openApproval(user)
    expect(slot('approval-blocked')).toHaveTextContent(/sem nota fiscal/i)
  })

  it('linha sem NF e sem CNPJ: o aviso fica numa linha própria, fora do nome do parceiro (PP-322)', async () => {
    // Lado a lado com o nome, o aviso duplo alargava a coluna do parceiro e
    // quebrava as demais. Cada um no seu elemento, e o texto inteiro no `title`
    // para quando a largura cortar.
    mockList.mockResolvedValue(
      page([statement({ id: 'a', hasAttachment: false, billedTo: null, billedToSource: null })]),
    )
    renderScreen()

    const blocker = await findSlot('row-blocker')
    expect(blocker).toHaveTextContent('sem nota fiscal, sem CNPJ de faturamento')
    expect(blocker).not.toHaveTextContent('Parceiro a')
    expect(screen.getByTitle('Parceiro a')).toHaveTextContent(/^Parceiro a$/)
    expect(screen.getByTitle('sem nota fiscal, sem CNPJ de faturamento')).toBeInTheDocument()
  })

  it('manda a senha na aprovação', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    mockBatch.mockResolvedValue(result([{ statementId: 'a', outcome: 'APPLIED' }]))
    renderScreen()
    const dialog = await openApproval(user)

    await checkChecklist(user, dialog)
    await user.type(within(dialog).getByLabelText(/sua senha/i), 'minha-senha')
    await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))

    // `mock.calls[0][0]` e não `toHaveBeenCalledWith`: o TanStack Query passa um
    // segundo argumento de contexto para a `mutationFn`, e a asserção por
    // igualdade de argumentos falharia por causa dele.
    await waitFor(() => expect(mockBatch).toHaveBeenCalled())
    expect(mockBatch.mock.calls[0][0]).toEqual({
      statementIds: ['a'],
      action: 'APPROVE',
      reason: undefined,
      password: 'minha-senha',
    })
  })

  it('NÃO manda senha nas outras ações', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a', status: 'SUBMITTED' })]))
    mockBatch.mockResolvedValue(result([{ statementId: 'a', outcome: 'APPLIED' }]))
    renderScreen()

    await select(user, 'Parceiro a')
    await user.click(screen.getByRole('button', { name: 'Iniciar análise' }))
    const dialog = await screen.findByRole('dialog')

    // Nem o campo existe: mandar um segredo que nada confere é pior do que
    // não mandar, porque o servidor o ignora e ninguém nota.
    expect(within(dialog).queryByLabelText(/sua senha/i)).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Iniciar análise' }))

    await waitFor(() => expect(mockBatch).toHaveBeenCalled())
    expect(mockBatch.mock.calls[0][0]).toMatchObject({
      action: 'START_REVIEW',
      password: undefined,
    })
  })
})

describe('MonthlyClosing — resultado parcial (3.11)', () => {
  it('mostra quem passou e quem não, com motivo, e mantém os recusados selecionados', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(
      page([
        statement({ id: 'a', status: 'SUBMITTED' }),
        statement({ id: 'b', status: 'SUBMITTED' }),
      ]),
    )
    mockBatch.mockResolvedValue(
      result([
        { statementId: 'a', outcome: 'APPLIED' },
        {
          statementId: 'b',
          outcome: 'REFUSED',
          code: 'STATEMENT_ILLEGAL_TRANSITION',
          status: 409,
          message: 'START_REVIEW is not legal from PAID',
        },
      ]),
    )
    renderScreen()

    await select(user, 'Parceiro a')
    await select(user, 'Parceiro b')
    await user.click(screen.getByRole('button', { name: 'Iniciar análise' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Iniciar análise' }))

    const results = await findSlot('batch-results')
    expect(results).toHaveTextContent('1 atualizado(s), 1 recusado(s)')
    // O motivo é traduzido: "transição ilegal" descreve o mecanismo, o
    // operador precisa saber que alguém chegou antes.
    expect(results).toHaveTextContent(/status mudou desde que a lista foi carregada/i)
    expect(results).toHaveTextContent('Parceiro b')

    expect(slot('selection-count')).toHaveTextContent('1 selecionado(s)')
    expect(screen.getByRole('checkbox', { name: 'Selecionar Parceiro b' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Selecionar Parceiro a' })).not.toBeChecked()
  })
})

describe('MonthlyClosing — a recusa da senha (3.12, 3.13)', () => {
  async function approveWith(user: ReturnType<typeof userEvent.setup>, error: ApiError) {
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    mockBatch.mockRejectedValue(error)
    renderScreen()

    await select(user, 'Parceiro a')
    await user.click(screen.getByRole('button', { name: 'Aprovar' }))
    const dialog = await screen.findByRole('dialog')
    for (const checkbox of within(dialog).getAllByRole('switch')) {
      await user.click(checkbox)
    }
    await user.type(within(dialog).getByLabelText(/sua senha/i), 'errada')
    await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))
    return dialog
  }

  it('senha incorreta: o modal continua aberto e diz que nada foi aprovado', async () => {
    const user = userEvent.setup()
    await approveWith(
      user,
      new ApiError({ status: 422, code: 'APPROVAL_PASSWORD_INVALID', message: 'bad' }),
    )

    expect(await findSlot('confirm-refusal')).toHaveTextContent(/nenhum extrato foi aprovado/i)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // A seleção intacta: refazer a conferência inteira por um erro de digitação
    // é o que faz o operador desistir da tela.
    expect(slot('selection-count')).toHaveTextContent('1 selecionado(s)')
  })

  it('a recusa fica só no modal — o default global de erro de mutation não toasta por cima', async () => {
    // Espelha a regra do `MutationCache` de `query-client.ts`: sem
    // `skipGlobalErrorToast`, todo erro de mutation vira um toast global, que
    // aqui apareceria em cima da recusa inline (e diria outra coisa).
    const globalToast = vi.fn()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      mutationCache: new MutationCache({
        onError: (_error, _variables, _context, mutation) => {
          if (!mutation.meta?.skipGlobalErrorToast) globalToast()
        },
      }),
    })
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    mockBatch.mockRejectedValue(
      new ApiError({ status: 422, code: 'APPROVAL_PASSWORD_INVALID', message: 'bad' }),
    )
    renderScreen(undefined, undefined, queryClient)

    await select(user, 'Parceiro a')
    await user.click(screen.getByRole('button', { name: 'Aprovar' }))
    const dialog = await screen.findByRole('dialog')
    for (const checkbox of within(dialog).getAllByRole('switch')) {
      await user.click(checkbox)
    }
    await user.type(within(dialog).getByLabelText(/sua senha/i), 'errada')
    await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))

    expect(await findSlot('confirm-refusal')).toBeInTheDocument()
    expect(globalToast).not.toHaveBeenCalled()
  })

  it('bloqueio temporário: informa e orienta esperar', async () => {
    const user = userEvent.setup()
    await approveWith(
      user,
      new ApiError({ status: 429, code: 'APPROVAL_PASSWORD_LOCKED', message: 'locked' }),
    )

    expect(await findSlot('confirm-refusal')).toHaveTextContent(/aguarde alguns minutos/i)
  })

  it('a senha não permanece na página depois de fechar o modal', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    renderScreen()

    await select(user, 'Parceiro a')
    await user.click(screen.getByRole('button', { name: 'Aprovar' }))
    let dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText(/sua senha/i), 'minha-senha')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(document.body.innerHTML).not.toContain('minha-senha')

    // E reabrir começa vazio, e não com o valor de antes — o campo vive no
    // modal, então desmontá-lo leva o segredo junto.
    await user.click(screen.getByRole('button', { name: 'Aprovar' }))
    dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText(/sua senha/i)).toHaveValue('')
  })
})

describe('MonthlyClosing — rejeição em lote (3.14)', () => {
  it('sem motivo a confirmação fica impedida; com motivo, ele vai no pedido', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' }), statement({ id: 'b' })]))
    mockBatch.mockResolvedValue(
      result([
        { statementId: 'a', outcome: 'APPLIED' },
        { statementId: 'b', outcome: 'APPLIED' },
      ]),
    )
    renderScreen()

    await select(user, 'Parceiro a')
    await select(user, 'Parceiro b')
    await user.click(screen.getByRole('button', { name: 'Rejeitar' }))
    const dialog = await screen.findByRole('dialog')

    const confirm = within(dialog).getByRole('button', { name: 'Rejeitar' })
    expect(confirm).toBeDisabled()

    // Só espaço em branco não é motivo — é o mesmo corte que o servidor faz.
    await user.type(within(dialog).getByLabelText(/motivo da rejeição/i), '   ')
    expect(confirm).toBeDisabled()

    await user.type(within(dialog).getByLabelText(/motivo da rejeição/i), 'nota ilegível')
    expect(confirm).toBeEnabled()

    await user.click(confirm)

    await waitFor(() => expect(mockBatch).toHaveBeenCalled())
    expect(mockBatch.mock.calls[0][0]).toEqual({
      statementIds: ['a', 'b'],
      action: 'REJECT',
      reason: 'nota ilegível',
      password: undefined,
    })
  })
})

describe('MonthlyClosing — limite do motivo da rejeição (PP-471)', () => {
  async function openBatchReject(user: ReturnType<typeof userEvent.setup>) {
    mockList.mockResolvedValue(page([statement({ id: 'a' }), statement({ id: 'b' })]))
    renderScreen()
    await select(user, 'Parceiro a')
    await select(user, 'Parceiro b')
    await user.click(screen.getByRole('button', { name: 'Rejeitar' }))
    return screen.findByRole('dialog')
  }

  it('o contador aparece ligado ao campo e acompanha o que é digitado', async () => {
    const user = userEvent.setup()
    const dialog = await openBatchReject(user)

    const field = within(dialog).getByLabelText(/motivo da rejeição/i)
    expect(field).toHaveAttribute('maxlength', String(STATEMENT_REJECTION_REASON_MAX_LENGTH))
    expect(field).toHaveAccessibleDescription('Restam 1000 caracteres')

    await user.type(field, 'nota ilegível')
    expect(field).toHaveAccessibleDescription('Restam 987 caracteres')
  })

  it('o campo para em 1000 caracteres, e o motivo no limite vai no pedido', async () => {
    const user = userEvent.setup()
    mockBatch.mockResolvedValue(
      result([
        { statementId: 'a', outcome: 'APPLIED' },
        { statementId: 'b', outcome: 'APPLIED' },
      ]),
    )
    const dialog = await openBatchReject(user)

    const field = within(dialog).getByLabelText(/motivo da rejeição/i)
    await user.click(field)
    await user.paste('a'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH + 200))
    expect(field).toHaveValue('a'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH))
    await user.type(field, 'b')
    expect(field).toHaveValue('a'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH))
    expect(field).toHaveAccessibleDescription('Limite de 1000 caracteres atingido')

    await user.click(within(dialog).getByRole('button', { name: 'Rejeitar' }))
    await waitFor(() => expect(mockBatch).toHaveBeenCalledTimes(1))
    expect(mockBatch.mock.calls[0][0].reason).toBe(
      'a'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH),
    )
  })

  it('o motivo sai cortado, e o corte não conta contra o limite', async () => {
    const user = userEvent.setup()
    mockBatch.mockResolvedValue(result([{ statementId: 'a', outcome: 'APPLIED' }]))
    const dialog = await openBatchReject(user)

    const field = within(dialog).getByLabelText(/motivo da rejeição/i)
    // 998 caracteres de texto entre espaços: a caixa enche, o enviado é menor.
    await user.click(field)
    await user.paste(` ${'c'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH - 2)} `)
    expect(field).toHaveAccessibleDescription('Limite de 1000 caracteres atingido')

    await user.click(within(dialog).getByRole('button', { name: 'Rejeitar' }))
    await waitFor(() => expect(mockBatch).toHaveBeenCalledTimes(1))
    expect(mockBatch.mock.calls[0][0].reason).toBe(
      'c'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH - 2),
    )
  })
})

describe('MonthlyClosing — aprovar um só reusa a mesma conferência (3.15)', () => {
  it('a declaração, o aviso e a senha valem igualmente para um extrato', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    renderScreen()

    await select(user, 'Parceiro a')
    await user.click(screen.getByRole('button', { name: 'Aprovar' }))
    const dialog = await screen.findByRole('dialog')

    expect(slot('irreversible-warning')).toBeInTheDocument()
    // As duas conferências, não uma — igual ao lote.
    expect(within(dialog).getAllByRole('switch')).toHaveLength(2)
    expect(within(dialog).getByLabelText(/sua senha/i)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Aprovar' })).toBeDisabled()
  })
})

describe('MonthlyClosing — menu de ações por linha (PP-324)', () => {
  /** Abre o menu da linha de `name` e devolve o `menu` aberto. */
  async function openRowMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(await screen.findByRole('button', { name: `Ações de ${name}` }))
    return screen.findByRole('menu')
  }

  function itemNames(menu: HTMLElement): string[] {
    return within(menu)
      .queryAllByRole('menuitem')
      .map((item) => item.textContent ?? '')
  }

  it('cada linha tem o seu controle, nomeado pelo parceiro', async () => {
    mockList.mockResolvedValue(page([statement({ id: 'a' }), statement({ id: 'b' })]))
    renderScreen()

    expect(await screen.findByRole('button', { name: 'Ações de Parceiro a' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ações de Parceiro b' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Ações' })).toBeInTheDocument()
  })

  it('o menu traz as ações do lote que o status daquele extrato permite', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(
      page([
        statement({ id: 'a', status: 'SUBMITTED' }),
        statement({ id: 'b', status: 'IN_REVIEW' }),
        statement({ id: 'c', status: 'APPROVED' }),
      ]),
    )
    renderScreen()

    expect(itemNames(await openRowMenu(user, 'Parceiro a'))).toEqual(['Iniciar análise'])
    await user.keyboard('{Escape}')
    expect(itemNames(await openRowMenu(user, 'Parceiro b'))).toEqual(['Aprovar', 'Rejeitar'])
    await user.keyboard('{Escape}')
    // Já aprovado: nem analisar, nem aprovar, nem rejeitar.
    expect(itemNames(await openRowMenu(user, 'Parceiro c'))).toEqual(['Marcar como paga'])
  })

  it('extrato sem ação possível: o menu abre e diz isso', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a', status: 'PAID' })]))
    renderScreen()

    const menu = await openRowMenu(user, 'Parceiro a')
    expect(itemNames(menu)).toEqual([])
    expect(menu).toHaveTextContent('Nenhuma ação disponível neste status.')
  })

  it('a ação que o usuário não pode executar não aparece no menu', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a', status: 'IN_REVIEW' })]))
    // A tela montada sem a guarda da rota, para um usuário sem a flag das
    // ações: a decisão do menu é dele, não só da rota.
    renderWithProviders(<MonthlyClosing />, {
      user: SEM_FLAG,
      initialEntries: ['/financeiro/fechamento?period=2026-08'],
    })

    const menu = await openRowMenu(user, 'Parceiro a')
    expect(itemNames(menu)).toEqual([])
    // IN_REVIEW admite ações: o que falta é permissão, e o texto não culpa o status.
    expect(menu).not.toHaveTextContent('neste status')
    expect(menu).toHaveTextContent('Seu perfil não pode executar as ações deste extrato.')
  })

  it('"Iniciar análise" pelo menu afeta só a linha e preserva a seleção das outras', async () => {
    const user = userEvent.setup()
    const { notify } = await import('../components/@core/CustomToast')
    mockList.mockResolvedValue(
      page([
        statement({ id: 'a' }),
        statement({ id: 'b' }),
        statement({ id: 'c', status: 'SUBMITTED' }),
      ]),
    )
    mockBatch.mockResolvedValue(result([{ statementId: 'c', outcome: 'APPLIED' }]))
    renderScreen()

    await select(user, 'Parceiro a')
    await select(user, 'Parceiro b')
    const menu = await openRowMenu(user, 'Parceiro c')
    await user.click(within(menu).getByRole('menuitem', { name: 'Iniciar análise' }))

    // A mesma confirmação do lote, com UM extrato.
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('1 extrato · 1 parceiro')
    expect(dialog).toHaveTextContent('Parceiro c')
    expect(dialog).not.toHaveTextContent('Parceiro a')
    await user.click(within(dialog).getByRole('button', { name: 'Iniciar análise' }))

    await waitFor(() => expect(mockBatch).toHaveBeenCalledTimes(1))
    expect(mockBatch.mock.calls[0][0]).toEqual({
      statementIds: ['c'],
      action: 'START_REVIEW',
      reason: undefined,
      password: undefined,
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(slot('selection-count')).toHaveTextContent('2 selecionado(s)')
    expect(screen.getByRole('checkbox', { name: 'Selecionar Parceiro a' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Selecionar Parceiro b' })).toBeChecked()
    expect(notify.success).toHaveBeenCalledWith('Ação concluída', 'Extrato atualizado.')
  })

  it('aprovar pelo menu exige a mesma conferência e a mesma senha, para aquele extrato só', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' }), statement({ id: 'b' })]))
    mockBatch.mockResolvedValue(result([{ statementId: 'b', outcome: 'APPLIED' }]))
    renderScreen()

    await select(user, 'Parceiro a')
    const menu = await openRowMenu(user, 'Parceiro b')
    await user.click(within(menu).getByRole('menuitem', { name: 'Aprovar' }))
    const dialog = await screen.findByRole('dialog')

    expect(slot('irreversible-warning')).toBeInTheDocument()
    const confirm = within(dialog).getByRole('button', { name: 'Aprovar' })
    expect(confirm).toBeDisabled()
    // O checklist do diálogo virou Switch na release (PP-286).
    for (const item of within(dialog).getAllByRole('switch')) await user.click(item)
    expect(within(dialog).getAllByRole('switch')).toHaveLength(2)
    expect(confirm).toBeDisabled()
    await user.type(within(dialog).getByLabelText(/sua senha/i), 's3nha')
    await user.click(confirm)

    await waitFor(() => expect(mockBatch).toHaveBeenCalledTimes(1))
    expect(mockBatch.mock.calls[0][0]).toEqual({
      statementIds: ['b'],
      action: 'APPROVE',
      reason: undefined,
      password: 's3nha',
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('checkbox', { name: 'Selecionar Parceiro a' })).toBeChecked()
  })

  it('rejeitar pelo menu exige o motivo, e ele vai no pedido daquele extrato', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' }), statement({ id: 'b' })]))
    mockBatch.mockResolvedValue(result([{ statementId: 'a', outcome: 'APPLIED' }]))
    renderScreen()

    const menu = await openRowMenu(user, 'Parceiro a')
    await user.click(within(menu).getByRole('menuitem', { name: 'Rejeitar' }))
    const dialog = await screen.findByRole('dialog')

    const confirm = within(dialog).getByRole('button', { name: 'Rejeitar' })
    expect(confirm).toBeDisabled()
    await user.type(within(dialog).getByLabelText(/motivo da rejeição/i), 'CNPJ divergente')
    await user.click(confirm)

    await waitFor(() => expect(mockBatch).toHaveBeenCalledTimes(1))
    expect(mockBatch.mock.calls[0][0]).toEqual({
      statementIds: ['a'],
      action: 'REJECT',
      reason: 'CNPJ divergente',
      password: undefined,
    })
  })

  it('a linha que estava selecionada sai da seleção quando a ação do menu a move', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' }), statement({ id: 'b' })]))
    mockBatch.mockResolvedValue(result([{ statementId: 'a', outcome: 'APPLIED' }]))
    renderScreen()

    await select(user, 'Parceiro a')
    await select(user, 'Parceiro b')
    const menu = await openRowMenu(user, 'Parceiro a')
    await user.click(within(menu).getByRole('menuitem', { name: 'Rejeitar' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText(/motivo da rejeição/i), 'nota ilegível')
    await user.click(within(dialog).getByRole('button', { name: 'Rejeitar' }))

    await waitFor(() => expect(slot('selection-count')).toHaveTextContent('1 selecionado(s)'))
    expect(screen.getByRole('checkbox', { name: 'Selecionar Parceiro b' })).toBeChecked()
  })

  it('a recusa do item pelo menu é dita em toast, e a seleção das outras continua', async () => {
    const user = userEvent.setup()
    const { notify } = await import('../components/@core/CustomToast')
    mockList.mockResolvedValue(
      page([statement({ id: 'a' }), statement({ id: 'b', status: 'SUBMITTED' })]),
    )
    mockBatch.mockResolvedValue(
      result([
        {
          statementId: 'b',
          outcome: 'REFUSED',
          code: 'STATEMENT_ILLEGAL_TRANSITION',
          status: 409,
        },
      ]),
    )
    renderScreen()

    await select(user, 'Parceiro a')
    const menu = await openRowMenu(user, 'Parceiro b')
    await user.click(within(menu).getByRole('menuitem', { name: 'Iniciar análise' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Iniciar análise' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(vi.mocked(notify.error).mock.calls[0]).toEqual([
      'Extrato não atualizado',
      expect.stringMatching(/outra pessoa moveu este extrato/),
    ])
    // O painel de resultado é do LOTE ("os recusados continuam selecionados");
    // a linha recusada pelo menu não estava na seleção.
    expect(slots('batch-results')).toHaveLength(0)
    expect(slot('selection-count')).toHaveTextContent('1 selecionado(s)')
    expect(screen.getByRole('checkbox', { name: 'Selecionar Parceiro a' })).toBeChecked()
  })

  it('pelo menu, um 500 do item não fala de "demais" — o pedido só levou aquele extrato', async () => {
    const user = userEvent.setup()
    const { notify } = await import('../components/@core/CustomToast')
    mockList.mockResolvedValue(page([statement({ id: 'b', status: 'SUBMITTED' })]))
    mockBatch.mockResolvedValue(result([{ statementId: 'b', outcome: 'REFUSED', status: 500 }]))
    renderScreen()

    const menu = await openRowMenu(user, 'Parceiro b')
    await user.click(within(menu).getByRole('menuitem', { name: 'Iniciar análise' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Iniciar análise' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [title, description] = vi.mocked(notify.error).mock.calls[0]
    expect(title).toBe('Extrato não atualizado')
    expect(description).not.toMatch(/demais/)
  })

  it('pelo menu, um 400 do pedido não manda revisar a seleção — ela não entrou no pedido', async () => {
    const user = userEvent.setup()
    const { notify } = await import('../components/@core/CustomToast')
    mockList.mockResolvedValue(
      page([statement({ id: 'a' }), statement({ id: 'b', status: 'SUBMITTED' })]),
    )
    mockBatch.mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 400', status: 400 }),
    )
    renderScreen()

    await select(user, 'Parceiro a')
    const menu = await openRowMenu(user, 'Parceiro b')
    await user.click(within(menu).getByRole('menuitem', { name: 'Iniciar análise' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Iniciar análise' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [, description] = vi.mocked(notify.error).mock.calls[0]
    expect(description).not.toMatch(/seleção/)
    expect(slot('selection-count')).toHaveTextContent('1 selecionado(s)')
  })

  it('pelo menu, uma resposta sem o item da linha não é anunciada como sucesso', async () => {
    const user = userEvent.setup()
    const { notify } = await import('../components/@core/CustomToast')
    mockList.mockResolvedValue(page([statement({ id: 'b', status: 'SUBMITTED' })]))
    mockBatch.mockResolvedValue(result([]))
    renderScreen()

    const menu = await openRowMenu(user, 'Parceiro b')
    await user.click(within(menu).getByRole('menuitem', { name: 'Iniciar análise' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Iniciar análise' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(vi.mocked(notify.error).mock.calls[0][0]).toBe('Extrato não atualizado')
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('o menu abre, percorre e fecha só pelo teclado, e o foco volta ao controle', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    renderScreen()

    const trigger = await screen.findByRole('button', { name: 'Ações de Parceiro a' })
    trigger.focus()
    await user.keyboard('{Enter}')

    const menu = await screen.findByRole('menu')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const [aprovar, rejeitar] = within(menu).getAllByRole('menuitem')
    // O item ativo é anunciado por `aria-activedescendant`, o padrão de menu.
    await waitFor(() => expect(menu).toHaveAttribute('aria-activedescendant', aprovar.id))
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(menu).toHaveAttribute('aria-activedescendant', rejeitar.id))

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(document.activeElement).toBe(trigger)
  })

  it('Enter no item escolhido abre a confirmação daquela ação', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    renderScreen()

    const trigger = await screen.findByRole('button', { name: 'Ações de Parceiro a' })
    trigger.focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('menu')
    await user.keyboard('{ArrowDown}{Enter}')

    const dialog = await screen.findByRole('dialog', { name: 'Rejeitar extratos' })
    expect(dialog.contains(document.activeElement)).toBe(true)
  })
})

describe('MonthlyClosing — motivo da rejeição na lista (PP-339)', () => {
  const MOTIVO_LONGO = [
    'A nota fiscal enviada não corresponde ao extrato deste período.',
    '',
    '1. O CNPJ do tomador é o da filial, e o extrato é faturado contra a matriz.',
    '2. O valor da nota (R$ 1.250,00) difere do total do extrato (R$ 1.520,00).',
    '3. A data de emissão é anterior ao fechamento do mês.',
    '',
    'Emita uma nova nota com o CNPJ da matriz e o valor do extrato e envie de novo por aqui.',
  ].join('\n')

  function rejected(overrides: Partial<StatementListItem> = {}) {
    return statement({ id: 'a', status: 'REJECTED', reason: 'nota ilegível', ...overrides })
  }

  function indicator(name = 'Parceiro a') {
    return screen.findByRole('button', { name: `Motivo da rejeição de ${name}` })
  }

  it('o extrato rejeitado mostra o motivo ali mesmo, ao acionar o indicador', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([rejected()]))
    renderScreen()

    const button = await indicator()
    // Junto do status: na mesma célula do selo.
    expect(button.closest('td')).toHaveTextContent('Rejeitados — aguardando nova NF')
    expect(slots('rejection-reason')).toHaveLength(0)

    await user.click(button)

    expect(await findSlot('rejection-reason')).toHaveTextContent('nota ilegível')
    // Nenhuma outra tela foi pedida para mostrá-lo.
    expect(mockDetail).not.toHaveBeenCalled()
  })

  it('motivo longo: o texto aparece inteiro, com as quebras, fora da célula da lista', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([rejected({ reason: MOTIVO_LONGO })]))
    renderScreen()

    await user.click(await indicator())

    const panel = await findSlot('rejection-reason')
    const text = within(panel).getByText(/A nota fiscal enviada/)
    expect(text.textContent).toBe(MOTIVO_LONGO)
    // As quebras de linha do motivo valem, e uma palavra comprida não estoura.
    expect(text).toHaveClass('whitespace-pre-wrap', 'break-words')
    // O painel é ancorado fora da tabela: a linha não cresce nem desalinha.
    expect(panel.closest('td')).toBeNull()
    expect(panel.closest('table')).toBeNull()
  })

  it('pelo teclado: o indicador recebe foco, Enter abre, Esc fecha e o foco volta', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([rejected()]))
    renderScreen()

    const button = await indicator()
    // Um botão de verdade na ordem de tabulação — não um `title` num ícone.
    expect(button.tagName).toBe('BUTTON')
    expect(button).not.toHaveAttribute('tabindex', '-1')
    button.focus()
    expect(document.activeElement).toBe(button)

    await user.keyboard('{Enter}')
    expect(await findSlot('rejection-reason')).toHaveTextContent('nota ilegível')
    expect(button).toHaveAttribute('aria-expanded', 'true')

    await user.keyboard('{Escape}')
    await waitFor(() => expect(slots('rejection-reason')).toHaveLength(0))
    expect(document.activeElement).toBe(button)
  })

  it('pelo toque: um toque no indicador apresenta o motivo, sem depender de passar o mouse', async () => {
    // `pointerType: 'touch'` — o caminho que uma dica de ferramenta não atende.
    const user = userEvent.setup({ pointerEventsCheck: 0 })
    mockList.mockResolvedValue(page([rejected()]))
    renderScreen()

    const button = await indicator()
    await user.pointer([
      { keys: '[TouchA>]', target: button },
      { keys: '[/TouchA]', target: button },
    ])

    expect(await findSlot('rejection-reason')).toHaveTextContent('nota ilegível')
  })

  it('extrato em qualquer outro status não tem o indicador', async () => {
    mockList.mockResolvedValue(
      page(
        (
          [
            'OPEN',
            'CLOSED',
            'PENDING_ATTACHMENT',
            'SUBMITTED',
            'IN_REVIEW',
            'APPROVED',
            'PAID',
          ] as const
        ).map((status) =>
          // Com um motivo "sobrando" na linha: o status é quem decide.
          statement({ id: status, status, reason: 'motivo de uma rejeição passada' }),
        ),
      ),
    )
    renderScreen()

    await screen.findByText('Parceiro PAID')
    expect(screen.queryByRole('button', { name: /motivo da rejeição/i })).toBeNull()
  })

  it('rejeitado sem motivo na resposta (API anterior): a linha fica como sempre foi', async () => {
    mockList.mockResolvedValue(page([rejected({ reason: undefined })]))
    renderScreen()

    await screen.findByText('Parceiro a')
    expect(screen.queryByRole('button', { name: /motivo da rejeição/i })).toBeNull()
  })

  it('rejeitado de novo depois de uma nova nota: a lista mostra o motivo mais recente', async () => {
    const user = userEvent.setup()
    // A primeira rejeição, depois a segunda — a API devolve sempre o motivo
    // em vigor, e a tela não guarda o anterior.
    mockList.mockResolvedValueOnce(page([rejected({ reason: 'CNPJ divergente' })]))
    mockList.mockResolvedValue(page([rejected({ reason: 'valor da nota difere do extrato' })]))
    const queryClient = createTestQueryClient()
    renderScreen(undefined, COM_FLAG, queryClient)

    await user.click(await indicator())
    expect(await findSlot('rejection-reason')).toHaveTextContent('CNPJ divergente')
    await user.keyboard('{Escape}')

    await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2))
    await user.click(await indicator())

    const panel = await findSlot('rejection-reason')
    expect(panel).toHaveTextContent('valor da nota difere do extrato')
    expect(panel).not.toHaveTextContent('CNPJ divergente')
  })

  it('o painel diz quando o extrato foi rejeitado, pelo statusChangedAt — e não inventa autor', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page([rejected({ statusChangedAt: '2026-09-02T15:30:00.000Z' })]))
    renderScreen()

    await user.click(await indicator())

    const date = await findSlot('rejection-date')
    expect(date).toHaveTextContent(/^Rejeitado em 02\/09\/2026 - 12:30$/)
    expect(date).not.toHaveTextContent(/por /)
  })
})

describe('MonthlyClosing — o atalho para a página do extrato (3.16)', () => {
  it('leva ao extrato detalhado daquele parceiro e mês, só com os consumidos', async () => {
    mockList.mockResolvedValue(page([statement({ id: 'a', period: '2026-08' })]))
    renderScreen(undefined, COM_EXTRATO)

    const link = await screen.findByRole('link', { name: /abrir/i })
    // Sem `status`, o Extrato Detalhado abriria com TODOS os status — o
    // `period` na URL desliga o padrão CONSUMED dele — e o total do recorte
    // não bateria com o do extrato.
    expect(link).toHaveAttribute(
      'href',
      '/financeiro/detalhado?establishment=est-a&period=2026-08&status=CONSUMED',
    )
  })

  it('o id do parceiro vem de `establishment.id` — a API não devolve `establishmentId` (PP-323)', async () => {
    // A linha como `GET /statements` a devolve de fato: o parceiro só existe
    // dentro de `establishment`. Lido de um `establishmentId` que o contrato
    // não tem, o link saía com `establishment=undefined`.
    mockList.mockResolvedValue(
      page([
        statement({
          id: 'a',
          establishment: { id: 'est-real', name: 'Padaria Real', city: 'Goiânia' },
        }),
      ]),
    )
    renderScreen(undefined, COM_EXTRATO)

    const link = await screen.findByRole('link', { name: /abrir/i })
    expect(link.getAttribute('href')).toContain('establishment=est-real')
    expect(link.getAttribute('href')).not.toContain('undefined')
  })

  it('sem o parceiro na linha não há link — nunca um filtro "undefined"', async () => {
    mockList.mockResolvedValue(page([statement({ id: 'a', establishment: undefined })]))
    renderScreen(undefined, COM_EXTRATO)

    expect(await screen.findByRole('checkbox', { name: 'Selecionar a' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /abrir/i })).toBeNull()
  })

  it('sem canViewDetailedStatement não há link — o destino só redirecionaria', async () => {
    // Perfil é dado de runtime (PP-47): quem revisa extratos não necessariamente
    // vê o extrato detalhado.
    mockList.mockResolvedValue(page([statement({ id: 'a', period: '2026-08' })]))
    renderScreen()

    expect(
      await screen.findByRole('checkbox', { name: 'Selecionar Parceiro a' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /abrir/i })).toBeNull()
  })
})

describe('MonthlyClosing — o nome do parceiro abre o extrato do mês (PP-59)', () => {
  it('leva à página do extrato mensal daquele parceiro e mês', async () => {
    mockList.mockResolvedValue(page([statement({ id: 'a', period: '2026-08' })]))
    renderScreen()

    const link = await screen.findByRole('link', { name: 'Parceiro a' })
    expect(link).toHaveAttribute('href', '/financeiro/extratos/est-a/2026-08?extrato=a')
  })

  it('sem o id do parceiro, o nome continua na célula, sem link', async () => {
    mockList.mockResolvedValue(
      page([
        statement({
          id: 'a',
          establishment: { name: 'Parceiro sem id', city: 'Goiânia' } as never,
        }),
      ]),
    )
    renderScreen()

    expect(await screen.findByText('Parceiro sem id')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Parceiro sem id' })).not.toBeInTheDocument()
  })
})

describe('MonthlyClosing — o cartão "Não fechados"', () => {
  it('soma OPEN e CLOSED, em destaque, separado das etapas da revisão', async () => {
    mockList.mockResolvedValue(
      page([
        statement({ id: 'a', status: 'OPEN', totalDueCents: 500 }),
        statement({ id: 'b', status: 'CLOSED', totalDueCents: 300 }),
        statement({ id: 'c', status: 'IN_REVIEW', totalDueCents: 999 }),
      ]),
    )
    renderScreen()

    // Os cartões já existem zerados antes de a lista chegar — esperar a
    // LINHA, não o botão, para não ler o resumo no estado de carregamento.
    await screen.findByText('Parceiro a')

    const card = screen.getByRole('button', { name: /não fechados/i })
    expect(within(card).getByText('2')).toBeInTheDocument()
    expect(within(card).getByText(/8,00/)).toBeInTheDocument()
  })

  it('clicar nele filtra a lista para OPEN e CLOSED juntos', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(
      page([
        statement({ id: 'a', status: 'OPEN' }),
        statement({ id: 'b', status: 'CLOSED' }),
        statement({ id: 'c', status: 'IN_REVIEW' }),
      ]),
    )
    renderScreen()

    await waitFor(() => expect(screen.getByText('Parceiro c')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /não fechados/i }))

    await waitFor(() => expect(screen.queryByText('Parceiro c')).not.toBeInTheDocument())
    expect(screen.getByText('Parceiro a')).toBeInTheDocument()
    expect(screen.getByText('Parceiro b')).toBeInTheDocument()
  })
})

describe('MonthlyClosing — coluna NF abre o painel lateral (PP-67 embutido)', () => {
  it('sem anexo, "Sem NF" ainda assim abre o painel — é como se envia a NF', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(
      page([
        statement({
          id: 'a',
          status: 'PENDING_ATTACHMENT',
          hasAttachment: false,
          attachment: null,
        }),
      ]),
    )
    mockDetail.mockResolvedValue(
      detail({ id: 'a', status: 'PENDING_ATTACHMENT', attachment: null }),
    )
    renderScreen()

    await user.click(await screen.findByRole('button', { name: /sem nf/i }))

    // "Aguardando NF" também é o rótulo do cartão de resumo; o botão "Enviar
    // NF" só existe dentro do painel, então ele sozinho já prova que abriu.
    // `findBy*`, não `getBy*`: o painel só monta depois que `getStatementDetail`
    // resolve, nunca com os campos (possivelmente incompletos) da LISTA.
    expect(await screen.findByText('Nota fiscal')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /enviar nf/i })).toBeInTheDocument()
  })

  it('"Ver NF" na linha abre o painel; "Ver NF" DENTRO do painel busca o detalhe e abre o anexo', async () => {
    const user = userEvent.setup()
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    mockList.mockResolvedValue(
      page([
        statement({
          id: 'a',
          status: 'SUBMITTED',
          hasAttachment: true,
          attachment: { key: 'k', present: true },
        }),
      ]),
    )
    mockDetail.mockResolvedValue({
      id: 'a',
      attachment: { key: 'k', present: true, url: 'https://files.example/nf-a.pdf' },
    } as unknown as StatementDetail)
    renderScreen()

    await user.click(await screen.findByRole('button', { name: /ver nf/i }))
    // Dentro do painel há um segundo botão "Ver NF" — o da linha só abre o
    // painel, quem busca o detalhe e abre a aba é o do painel.
    const panelViewButton = (await screen.findAllByRole('button', { name: /ver nf/i }))[1]
    await user.click(panelViewButton)

    await waitFor(() => expect(mockDetail).toHaveBeenCalledWith('a'))
    expect(openSpy).toHaveBeenCalledWith('https://files.example/nf-a.pdf', '_blank')
  })

  it('fecha o painel pelo botão "Fechar"', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(
      page([
        statement({
          id: 'a',
          status: 'SUBMITTED',
          hasAttachment: true,
          attachment: { key: 'k', present: true },
        }),
      ]),
    )
    mockDetail.mockResolvedValue(
      detail({ id: 'a', status: 'SUBMITTED', attachment: { key: 'k', present: true } }),
    )
    renderScreen()

    await user.click(await screen.findByRole('button', { name: /ver nf/i }))
    // "Nota fiscal" é o título do painel — único na tela, ao contrário de "NF
    // recebida", que também aparece no cartão do resumo e no badge da linha.
    expect(await screen.findByText('Nota fiscal')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByText('Nota fiscal')).not.toBeInTheDocument()
  })

  it('envia a NF de um extrato "Aguardando NF" pelo painel, sem sair da tela', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(
      page([
        statement({
          id: 'a',
          status: 'PENDING_ATTACHMENT',
          hasAttachment: false,
          attachment: null,
        }),
      ]),
    )
    vi.mocked(presignUpload).mockResolvedValue({
      key: 'key-1',
      url: 'https://s3.example/put',
      expiresAt: '2026-01-01T00:00:00Z',
    })
    vi.mocked(uploadFileToPresignedUrl).mockResolvedValue(undefined)
    vi.mocked(attachStatementDocument).mockResolvedValue({
      id: 'a',
      status: 'PENDING_ATTACHMENT',
    } as unknown as StatementDetail)
    vi.mocked(transitionStatement).mockResolvedValue({
      id: 'a',
      status: 'SUBMITTED',
      attachment: { key: 'key-1', present: true },
      totalDueCents: 10_000,
    } as unknown as StatementDetail)
    mockDetail.mockResolvedValue(
      detail({ id: 'a', status: 'PENDING_ATTACHMENT', attachment: null }),
    )
    renderScreen()

    await user.click(await screen.findByRole('button', { name: /sem nf/i }))
    // `findBy*`: o botão só existe depois que `getStatementDetail` resolve e
    // o painel monta com o detalhe, não com a linha.
    await user.click(await screen.findByRole('button', { name: /enviar nf/i }))
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File([new Uint8Array(1)], 'nf.pdf', { type: 'application/pdf' })
    await user.upload(input, file)
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    await waitFor(() => expect(transitionStatement).toHaveBeenCalledWith('a', { action: 'SUBMIT' }))

    // A LINHA por trás do painel já reflete o novo status, sem esperar o
    // refetch — é o que `handleNfChanged` funde no cache da lista. "Parceiro
    // a" também aparece no cabeçalho do painel, então a linha é isolada pelo
    // `<tr>` mais próximo.
    await waitFor(() => {
      const row = screen
        .getAllByText('Parceiro a')
        .find((el) => el.closest('tr'))
        ?.closest('tr')
      expect(within(row as HTMLElement).getByText('NF recebida')).toBeInTheDocument()
    })
  })

  it('é um dialog acessível, e Esc fecha só o modal interno do painel quando ele está aberto', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(
      page([
        statement({
          id: 'a',
          status: 'PENDING_ATTACHMENT',
          hasAttachment: false,
          attachment: null,
        }),
      ]),
    )
    mockDetail.mockResolvedValue(
      detail({ id: 'a', status: 'PENDING_ATTACHMENT', attachment: null }),
    )
    renderScreen()

    await user.click(await screen.findByRole('button', { name: /sem nf/i }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')

    // Abre o modal interno "Enviar NF" do painel — um Esc aqui não pode
    // fechar os dois diálogos ao mesmo tempo (ver `nfModalOpen`).
    await user.click(await screen.findByRole('button', { name: /enviar nf/i }))
    expect(await screen.findByRole('heading', { name: 'Enviar Nota Fiscal' })).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(2)

    await user.keyboard('{Escape}')

    // O modal de envio fechou, mas o painel lateral continua aberto.
    expect(screen.queryByRole('heading', { name: 'Enviar Nota Fiscal' })).not.toBeInTheDocument()
    expect(screen.getByText('Nota fiscal')).toBeInTheDocument()

    // Sem modal interno aberto, Esc fecha o painel lateral normalmente.
    await user.keyboard('{Escape}')
    expect(screen.queryByText('Nota fiscal')).not.toBeInTheDocument()
  })
})

describe('MonthlyClosing — colunas Status, Consumidos e Parado há', () => {
  it('Status usa o StatusBadge compartilhado com o rótulo da etapa', async () => {
    mockList.mockResolvedValue(page([statement({ id: 'a', status: 'APPROVED' })]))
    renderScreen()

    const row = (await screen.findByText('Parceiro a')).closest('tr') as HTMLElement
    expect(within(row).getByText('Aprovados')).toBeInTheDocument()
  })

  it('OPEN e CLOSED mostram um rótulo amigável na linha, não o status cru', async () => {
    mockList.mockResolvedValue(page([statement({ id: 'a', status: 'OPEN' })]))
    renderScreen()

    const row = (await screen.findByText('Parceiro a')).closest('tr') as HTMLElement
    expect(within(row).getByText('Em aberto')).toBeInTheDocument()
    expect(within(row).queryByText('OPEN')).not.toBeInTheDocument()
  })

  it('Consumidos e Parado há vêm da linha, não do resumo', async () => {
    mockList.mockResolvedValue(
      page([
        statement({
          id: 'a',
          consumedCount: 7,
          statusChangedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
        }),
      ]),
    )
    renderScreen()

    const row = (await screen.findByText('Parceiro a')).closest('tr') as HTMLElement
    expect(within(row).getByText('7')).toBeInTheDocument()
    expect(within(row).getByText(/há 3 dias/)).toBeInTheDocument()
  })
})

describe('MonthlyClosing — colunas alinhadas com dado ausente ou longo (PP-322)', () => {
  /** A célula de uma linha sob o cabeçalho `header` — pela posição da coluna. */
  function cellOf(row: HTMLElement, header: string): HTMLElement {
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent?.trim())
    const index = headers.indexOf(header)
    if (index < 0) throw new Error(`Nenhuma coluna "${header}"`)
    return within(row).getAllByRole('cell')[index]
  }

  function rows(): HTMLElement[] {
    return slots('statement-row')
  }

  /** Toda linha tem uma célula por coluna, e nenhuma célula quebra o conteúdo. */
  function expectAligned() {
    const columns = screen.getAllByRole('columnheader').length
    for (const row of rows()) {
      const cells = within(row).getAllByRole('cell')
      expect(cells).toHaveLength(columns)
      for (const cell of cells) expect(cell).toHaveClass('whitespace-nowrap')
    }
  }

  it('linha sem CNPJ de faturamento ao lado de linhas que o têm', async () => {
    mockList.mockResolvedValue(
      page([
        statement({ id: 'a' }),
        statement({ id: 'b', hasAttachment: false, billedTo: null, billedToSource: null }),
        statement({ id: 'c' }),
      ]),
    )
    renderScreen()
    await screen.findByText('Parceiro b')

    const [comCnpj, semCnpj] = rows()
    expectAligned()
    // A coluna do CNPJ continua lá, com um traço — nunca uma célula a menos,
    // que puxaria "Extrato" para debaixo de "CNPJ faturado".
    expect(cellOf(comCnpj, 'Sala / CNPJ')).toHaveTextContent('11.222.333/0001-81')
    expect(cellOf(semCnpj, 'Sala / CNPJ')).toHaveTextContent(/—$/)
    expect(cellOf(semCnpj, 'Sala / CNPJ')).not.toHaveTextContent(/\d{2}\.\d{3}/)
    // O aviso mora na célula do parceiro, numa linha própria, cortado com
    // reticências — é o que impede que ele alargue a coluna.
    const blocker = within(cellOf(semCnpj, 'Parceiro')).getByTitle(
      'sem nota fiscal, sem CNPJ de faturamento',
    )
    expect(blocker).toHaveClass('truncate')
    expect(within(comCnpj).queryByTitle(/sem CNPJ/)).toBeNull()
  })

  it('nome de parceiro longo: a coluna tem teto e o nome inteiro fica no `title`', async () => {
    const longName =
      'Restaurante e Churrascaria Recanto das Águas Quentes do Cerrado Goiano — Unidade Setor Bueno'
    mockList.mockResolvedValue(
      page([
        statement({ id: 'a', establishment: { id: 'est-a', name: longName, city: 'Goiânia' } }),
        statement({ id: 'b' }),
      ]),
    )
    renderScreen()

    const name = await screen.findByTitle(longName)
    expectAligned()
    expect(name).toHaveTextContent(longName)
    expect(name).toHaveClass('truncate')
    // O teto é do contêiner do nome: sem ele, `truncate` não tem o que cortar
    // e a coluna cresce até empurrar as vizinhas.
    expect(name.parentElement).toHaveClass('max-w-[320px]')
    expect(cellOf(rows()[0], 'Parceiro')).toContainElement(name)
  })

  it('campos vazios: cada um ocupa a sua célula com um traço, sem "undefined"', async () => {
    // A linha mais pobre que o contrato permite: sem parceiro, sem CNPJ
    // resolvido e sem a marca de anexo.
    mockList.mockResolvedValue(
      page([
        statement({ id: 'a' }),
        statement({
          id: 'b',
          establishment: undefined,
          billedTo: null,
          billedToSource: null,
          hasAttachment: undefined,
          consumedCount: 0,
          totalDueCents: 0,
        }),
      ]),
    )
    renderScreen()
    await screen.findByText('Parceiro a')

    const empty = rows()[1]
    expectAligned()
    expect(within(cellOf(empty, 'Parceiro')).getByText('—')).toBeInTheDocument()
    expect(cellOf(empty, 'Sala / CNPJ')).toHaveTextContent(/—$/)
    expect(cellOf(empty, 'Extrato')).toHaveTextContent(/^—$/)
    expect(cellOf(empty, 'Consumidos')).toHaveTextContent(/^0$/)
    expect(empty).not.toHaveTextContent(/undefined|null/)
  })
})

describe('MonthlyClosing — carregando, vazio e erro', () => {
  it('carregando: esqueleto no lugar das linhas', () => {
    mockList.mockReturnValue(new Promise(() => {}))
    renderScreen()
    expect(slots('skeleton-row').length).toBeGreaterThan(0)
  })

  it('vazio: diz que o recorte não tem extrato', async () => {
    renderScreen()
    expect(await screen.findByText(/nenhum extrato neste recorte/i)).toBeInTheDocument()
  })

  it('403: diz que o perfil não tem acesso, nunca o status cru', async () => {
    mockList.mockRejectedValue(new ApiError({ status: 403, message: 'Forbidden' }))
    renderScreen()

    expect(await screen.findByText(/não tem acesso ao fechamento mensal/i)).toBeInTheDocument()
    expect(screen.queryByText(/403/)).not.toBeInTheDocument()
  })
})

describe('MonthlyClosing — o mês que não coube na página (A2)', () => {
  it('avisa quando o mês tem mais extratos do que a tela carrega', async () => {
    // `total` é o do FILTRO; `items` é o que coube. A tela ignorava `total` e
    // mostrava 200 de 250 sem dizer nada — o operador fechava o mês achando
    // que tinha visto tudo.
    mockList.mockResolvedValue({
      items: [statement({ id: 'a' })],
      total: 250,
      limit: 200,
      offset: 0,
    })
    renderScreen()

    const aviso = await findSlot('truncation-warning')
    expect(aviso).toHaveTextContent('250')
    expect(aviso).toHaveTextContent(/carrega no máximo/i)
    // A orientação tem de ser um filtro que REDUZ o que a API devolve. A etapa
    // é aplicada em memória sobre os 200 já carregados e não traria os que
    // ficaram de fora; só o parceiro vai à consulta.
    expect(aviso).toHaveTextContent(/filtre por parceiro/i)
    expect(aviso).not.toHaveTextContent(/por etapa/i)
  })

  it('não avisa nada quando o mês cabe inteiro', async () => {
    mockList.mockResolvedValue(page([statement({ id: 'a' }), statement({ id: 'b' })]))
    renderScreen()

    await screen.findByText('Parceiro a')
    expect(slots('truncation-warning')).toHaveLength(0)
  })
})

describe('MonthlyClosing — foco no diálogo (M4)', () => {
  async function abrirAprovacao(user: ReturnType<typeof userEvent.setup>) {
    mockList.mockResolvedValue(page([statement({ id: 'a' })]))
    renderScreen()
    await select(user, 'Parceiro a')
    await user.click(screen.getByRole('button', { name: 'Aprovar' }))
    return screen.findByRole('dialog')
  }

  it('leva o foco para dentro do diálogo ao abrir', async () => {
    const user = userEvent.setup()
    const dialog = await abrirAprovacao(user)

    expect(dialog.contains(document.activeElement)).toBe(true)
  })

  it('Tab não escapa para a tabela atrás — onde ficam as caixas do lote', async () => {
    const user = userEvent.setup()
    const dialog = await abrirAprovacao(user)

    // Voltas suficientes para dar a volta completa na lista de focáveis.
    for (let i = 0; i < 12; i += 1) {
      await user.tab()
      expect(dialog.contains(document.activeElement)).toBe(true)
    }
  })

  it('devolve o foco a quem abriu, ao fechar', async () => {
    const user = userEvent.setup()
    const dialog = await abrirAprovacao(user)

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    // Sem isto o foco volta para o `<body>` e quem navega por teclado
    // recomeça do topo da página a cada lote.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Aprovar' }))
  })
})

describe('MonthlyClosing — referência quantitativa (review da PR #140)', () => {
  it('a coluna de vouchers mostra "+ Q quantitativos" ao lado da contagem financeira', async () => {
    mockList.mockResolvedValue(
      page([statement({ id: 'a', consumedCount: 9, quantitativeCount: 3 })]),
    )
    renderScreen()
    const row = (await screen.findByText('Parceiro a')).closest('tr') as HTMLElement
    expect(within(row).getByText('+ 3 quantitativos')).toBeInTheDocument()
  })

  it('sem quantitativos (ou API anterior ao PP-94), nada a mais', async () => {
    mockList.mockResolvedValue(page([statement({ id: 'a', consumedCount: 9 })]))
    renderScreen()
    const row = (await screen.findByText('Parceiro a')).closest('tr') as HTMLElement
    expect(within(row).queryByText(/quantitativo/)).not.toBeInTheDocument()
  })
})

describe('MonthlyClosing — extrato por sala (PP-198)', () => {
  const GAV = { id: 'co-1', name: 'GAV SPE Gramado', acronym: 'GAV', document: '11222333000181' }
  const OUTRA = { id: 'co-2', name: 'Outra SPE', acronym: null, document: '99888777000166' }
  const DIA = { id: 'u-dia', name: 'GRAMADO - DIA' }
  const NOITE = { id: 'u-noite', name: 'GRAMADO - NOITE' }
  const CANELA = { id: 'u-canela', name: 'CANELA' }
  const LUGANO = { id: 'est-lugano', name: 'LUGANO', city: 'Gramado' }

  /** O LUGANO do UAT: duas salas da mesma empresa e uma de outra, no mesmo mês. */
  function lugano() {
    return [
      statement({ id: 'dia', establishment: LUGANO, salesUnit: DIA, company: GAV }),
      statement({ id: 'noite', establishment: LUGANO, salesUnit: NOITE, company: GAV }),
      statement({
        id: 'canela',
        establishment: LUGANO,
        salesUnit: CANELA,
        company: OUTRA,
        billedTo: { companyId: 'co-2', name: 'Outra SPE', cnpj: '99888777000166' },
      }),
    ]
  }

  /** O fechamento com uma sonda do endereço — é onde os filtros moram. */
  function renderWithLocation(entry: string) {
    function LocationProbe() {
      const location = useLocation()
      return <output data-testid="location">{location.search}</output>
    }
    return renderWithProviders(
      <Routes>
        <Route element={<RequirePermission requirement="canReviewStatements" />}>
          <Route
            path="/financeiro/fechamento"
            element={
              <>
                <MonthlyClosing />
                <LocationProbe />
              </>
            }
          />
        </Route>
      </Routes>,
      { user: COM_FLAG, initialEntries: [entry] },
    )
  }

  function search(): URLSearchParams {
    return new URLSearchParams(screen.getByTestId('location').textContent ?? '')
  }

  it('duas salas do mesmo CNPJ são duas linhas, cada uma com a sua sala e o CNPJ faturado', async () => {
    mockList.mockResolvedValue(page(lugano()))
    renderScreen()

    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(3))
    const cells = slots('sales-unit-cell')
    expect(cells[0]).toHaveTextContent('GRAMADO - DIA')
    expect(cells[0]).toHaveTextContent('GAV · CNPJ 11.222.333/0001-81')
    expect(cells[1]).toHaveTextContent('GRAMADO - NOITE')
    expect(cells[1]).toHaveTextContent('GAV · CNPJ 11.222.333/0001-81')
    expect(cells[2]).toHaveTextContent('CANELA')
    expect(cells[2]).toHaveTextContent('Outra SPE · CNPJ 99.888.777/0001-66')
    // Cada linha abre o SEU extrato, e a caixa de seleção diz qual sala é.
    expect(
      screen.getByRole('checkbox', { name: 'Selecionar LUGANO · GRAMADO - NOITE' }),
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole('link', { name: 'LUGANO' }).map((l) => l.getAttribute('href')),
    ).toEqual([
      '/financeiro/extratos/est-lugano/2026-08?extrato=dia',
      '/financeiro/extratos/est-lugano/2026-08?extrato=noite',
      '/financeiro/extratos/est-lugano/2026-08?extrato=canela',
    ])
  })

  it('o extrato sem sala aparece como "Sem sala"', async () => {
    mockList.mockResolvedValue(page([statement({ id: 'x', salesUnit: null, company: GAV })]))
    renderScreen()

    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(1))
    expect(slot('sales-unit-cell')).toHaveTextContent('Sem sala')
  })

  it('a Empresa da URL traz as salas daquela empresa; a Sala, só a dela', async () => {
    mockList.mockResolvedValue(page(lugano()))
    const { unmount } = renderScreen('/financeiro/fechamento?period=2026-08&company=co-1')

    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(2))
    expect(slots('sales-unit-cell').map((c) => c.textContent)).toEqual([
      expect.stringContaining('GRAMADO - DIA'),
      expect.stringContaining('GRAMADO - NOITE'),
    ])
    unmount()

    renderScreen('/financeiro/fechamento?period=2026-08&salesUnit=u-noite')
    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(1))
    expect(slot('sales-unit-cell')).toHaveTextContent('GRAMADO - NOITE')
  })

  it('o resumo por etapa segue o recorte de sala', async () => {
    mockList.mockResolvedValue(
      page([
        statement({
          id: 'dia',
          establishment: LUGANO,
          salesUnit: DIA,
          company: GAV,
          totalDueCents: 1000,
        }),
        statement({
          id: 'noite',
          establishment: LUGANO,
          salesUnit: NOITE,
          company: GAV,
          totalDueCents: 2500,
        }),
      ]),
    )
    renderScreen('/financeiro/fechamento?period=2026-08&salesUnit=u-dia')

    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(1))
    const card = screen.getByRole('button', { name: /Em análise/ })
    expect(card).toHaveTextContent(/Em análise\s*1R\$/)
    expect(card).toHaveTextContent(/10,00/)
    expect(card).not.toHaveTextContent(/35,00/)
  })

  it('escolher Empresa e Sala escreve na URL; trocar a empresa recomeça a sala', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page(lugano()))
    renderWithLocation('/financeiro/fechamento?period=2026-08')
    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(3))

    await user.click(screen.getByPlaceholderText('Todas as salas'))
    await user.click(await screen.findByRole('option', { name: 'CANELA' }))
    await waitFor(() => expect(search().get('salesUnit')).toBe('u-canela'))
    expect(slots('sales-unit-cell')).toHaveLength(1)

    await user.click(screen.getByPlaceholderText('Todas as empresas'))
    await user.click(await screen.findByRole('option', { name: /GAV — GAV SPE Gramado/ }))
    await waitFor(() => expect(search().get('company')).toBe('co-1'))
    expect(search().get('salesUnit')).toBeNull()
    expect(slots('sales-unit-cell')).toHaveLength(2)

    // A Sala só oferece as salas da empresa escolhida.
    await user.click(screen.getByPlaceholderText('Todas as salas'))
    expect(await screen.findByRole('option', { name: 'GRAMADO - DIA' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'CANELA' })).toBeNull()
  })

  it('limpar a Sala tira o filtro da URL', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page(lugano()))
    renderWithLocation('/financeiro/fechamento?period=2026-08&salesUnit=u-dia')

    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(1))
    expect(slot('sales-unit-cell')).toHaveTextContent('GRAMADO - DIA')

    await user.click(screen.getByRole('button', { name: 'Limpar seleção' }))
    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(3))
    expect(search().get('salesUnit')).toBeNull()
  })

  it('a empresa da URL sem extrato no mês não filtra uma lista vazia', async () => {
    mockList.mockResolvedValue(page(lugano()))
    renderScreen('/financeiro/fechamento?period=2026-08&company=co-sem-extrato')

    // Sem isto, o seletor mostraria "Todas as empresas" sobre uma lista vazia.
    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(3))
    expect(screen.queryByText('Nenhum extrato neste recorte.')).toBeNull()
  })

  it('a sala da URL que não tem extrato no mês (outro período) não filtra', async () => {
    mockList.mockResolvedValue(page(lugano()))
    renderScreen('/financeiro/fechamento?period=2026-08&salesUnit=u-de-outro-mes')

    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(3))
  })

  it('a sala que não é da empresa escolhida não filtra', async () => {
    mockList.mockResolvedValue(page(lugano()))
    renderScreen('/financeiro/fechamento?period=2026-08&company=co-1&salesUnit=u-canela')

    // A sala fica de fora (é da OUTRA), a empresa vale: as duas salas da GAV.
    await waitFor(() => expect(slots('sales-unit-cell')).toHaveLength(2))
  })

  it('aprovar três extratos do mesmo parceiro é selecionar três linhas; o resumo conta as salas', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(page(lugano()))
    renderScreen()

    await user.click(
      await screen.findByRole('checkbox', { name: 'Selecionar LUGANO · GRAMADO - DIA' }),
    )
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar LUGANO · GRAMADO - NOITE' }))
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar LUGANO · CANELA' }))
    await user.click(screen.getByRole('button', { name: 'Aprovar' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/3 extratos · 1 parceiro · 3 salas/)).toBeInTheDocument()
    expect(within(dialog).getByText(/GRAMADO - NOITE/)).toBeInTheDocument()
  })

  it('um lote com um extrato sem sala não conta uma sala a mais', async () => {
    const user = userEvent.setup()
    mockList.mockResolvedValue(
      page([
        statement({ id: 'dia', establishment: LUGANO, salesUnit: DIA, company: GAV }),
        statement({ id: 'sem', establishment: LUGANO, salesUnit: null, company: GAV }),
      ]),
    )
    renderScreen()

    await user.click(await screen.findByRole('checkbox', { name: 'Selecionar todos do recorte' }))
    await user.click(screen.getByRole('button', { name: 'Aprovar' }))

    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(/2 extratos · 1 parceiro · 1 sala · 1 sem sala/),
    ).toBeInTheDocument()
  })
})
