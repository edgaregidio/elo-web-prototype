import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MonthCards } from './MonthCards'
import { getAccountSummary } from '../../account/api/account-api'
import { listStatements } from '../../statements/api/statements-api'
import {
  STATEMENT_STATUSES,
  STATEMENT_STATUS_LABELS,
  type StatementListItem,
} from '../../statements/types/statement.types'
import { httpError } from '../../../lib/errors'

const perm = vi.hoisted(() => ({ on: true }))
vi.mock('../../auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: () => perm.on }),
}))
vi.mock('../../auth/context/use-auth', () => ({
  useAuth: () => ({ user: { establishmentId: 'est-1' } }),
}))
vi.mock('../../statements/api/statements-api', () => ({ listStatements: vi.fn() }))
vi.mock('../../account/api/account-api', () => ({ getAccountSummary: vi.fn() }))

const item = (n: number, status: StatementListItem['status'] = 'PAID'): StatementListItem => ({
  id: `s${n}`,
  period: `2026-${String(n).padStart(2, '0')}`,
  status,
  consumedCount: n * 3,
  exceptionsApprovedCount: 0,
  totalDueCents: n * 10050,
  statusChangedAt: '2026-10-28T10:00:00.000Z',
})
const page = (items: StatementListItem[]) =>
  ({ items, total: items.length, limit: 5, offset: 0 }) as never
const summary = (over: object = {}) =>
  ({
    establishmentId: 'est-1',
    period: '2026-10',
    asOf: 'x',
    creditCount: 0,
    debitCount: 0,
    quantitativeCount: 0,
    ...over,
  }) as never

function renderCards() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <MonthCards />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  perm.on = true
  vi.mocked(listStatements).mockResolvedValue(page([item(10), item(9)]))
  vi.mocked(getAccountSummary).mockResolvedValue(summary({ currentBalanceCents: 123456 }))
})

describe('MonthCards', () => {
  it('mostra os cards com mês, estado, check-ins e valor em centavos, e o saldo a receber', async () => {
    renderCards()
    expect(await screen.findByText('outubro de 2026')).toBeInTheDocument()
    expect(screen.getByText('30 check-ins')).toBeInTheDocument()
    expect(screen.getByText(/R\$\s*1\.005,00/)).toBeInTheDocument()
    expect(screen.getByText('Saldo a receber')).toBeInTheDocument()
    expect(document.querySelector('[data-slot="balance-card"]')).toHaveTextContent(
      /R\$\s*1\.234,56/,
    )
  })

  it('cada card abre /parceiro/extratos/:id e "Ver todos" abre a lista', async () => {
    renderCards()
    const card = (await screen.findByText('outubro de 2026')).closest('a')
    expect(card).toHaveAttribute('href', '/parceiro/extratos/s10')
    expect(screen.getByRole('link', { name: 'Ver todos' })).toHaveAttribute(
      'href',
      '/parceiro/extratos',
    )
  })

  it('usa os rótulos dos 8 estados', async () => {
    vi.mocked(listStatements).mockResolvedValue(
      page(STATEMENT_STATUSES.map((status, i) => item(i + 1, status))),
    )
    renderCards()
    await screen.findByText('janeiro de 2026')
    for (const status of STATEMENT_STATUSES) {
      expect(screen.getByText(STATEMENT_STATUS_LABELS[status])).toBeInTheDocument()
    }
  })

  it('saldo negativo é "Crédito da GAV", sem sinal', async () => {
    vi.mocked(getAccountSummary).mockResolvedValue(summary({ currentBalanceCents: -5000 }))
    renderCards()
    await screen.findByText('outubro de 2026')
    const balance = await waitFor(() => {
      const el = document.querySelector('[data-slot="balance-card"]')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    expect(balance).toHaveTextContent('Crédito da GAV com o parceiro')
    expect(balance).toHaveTextContent(/R\$\s*50,00/)
    expect(balance.textContent).not.toMatch(/-/)
  })

  it('currentBalanceCents ausente: sem card de saldo e nenhum R$ 0,00', async () => {
    vi.mocked(getAccountSummary).mockResolvedValue(summary())
    renderCards()
    await screen.findByText('outubro de 2026')
    await waitFor(() => expect(getAccountSummary).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByText('Carregando o saldo…')).not.toBeInTheDocument())
    expect(document.querySelector('[data-slot="balance-card"]')).toBeNull()
    expect(document.body.textContent).not.toMatch(/R\$\s*0,00/)
  })

  it('sem a dupla de flags nada é renderizado nem pedido', async () => {
    perm.on = false
    const { container } = renderCards()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(container).toBeEmptyDOMElement()
    expect(listStatements).not.toHaveBeenCalled()
    expect(getAccountSummary).not.toHaveBeenCalled()
  })

  it('erro nos extratos mostra "Tentar de novo" só ali; o saldo segue na tela', async () => {
    vi.mocked(listStatements).mockRejectedValueOnce(
      httpError('statement.list', 403, { technicalMessage: 'x' }),
    )
    vi.mocked(listStatements).mockResolvedValueOnce(page([item(10)]))
    renderCards()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Você não tem acesso aos extratos desse estabelecimento.')
    expect(await screen.findByText('Saldo a receber')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('outubro de 2026')).toBeInTheDocument()
  })

  it('erro no saldo mostra "Tentar de novo" só ali; os cards seguem na tela', async () => {
    vi.mocked(getAccountSummary).mockRejectedValueOnce(
      httpError('account.summary', 403, { technicalMessage: 'x' }),
    )
    vi.mocked(getAccountSummary).mockResolvedValueOnce(summary({ currentBalanceCents: 100 }))
    renderCards()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A conta do parceiro não está disponível para o seu perfil.',
    )
    expect(await screen.findByText('outubro de 2026')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Saldo a receber')).toBeInTheDocument()
  })
})
