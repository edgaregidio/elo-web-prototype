import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ExtratoDetalhe } from './ExtratoDetalhe'
import { getStatementDetail } from '../../features/statements/api/statements-api'
import {
  STATEMENT_STATUSES,
  STATEMENT_STATUS_LABELS,
  type StatementDetail,
} from '../../features/statements/types/statement.types'
import { httpError } from '../../lib/errors'
import {
  ATTACH_REQUIRES_ADMIN,
  TOTALS_REQUIRE_ADMIN,
} from '../../features/partner-area/statements/restriction-texts'

const perm = vi.hoisted(() => ({ monthly: true, attach: false }))
vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({
    can: (p: string) =>
      (p === 'canViewMonthlyHistory' && perm.monthly) ||
      (p === 'canAttachFilesToGav' && perm.attach),
    isPermissionsCatalogLoading: false,
  }),
}))
vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: { establishmentId: null } }),
}))
vi.mock('../../features/statements/api/statements-api', () => ({ getStatementDetail: vi.fn() }))

const detail = (over: Partial<StatementDetail> = {}): StatementDetail => ({
  id: 's1',
  period: '2026-10',
  status: 'PENDING_ATTACHMENT',
  consumedCount: 42,
  quantitativeCount: 7,
  exceptionsApprovedCount: 3,
  exceptionsOpenedCount: 2,
  consumedTotalCents: 150000,
  exceptionsTotalCents: 25050,
  // Propositalmente diferente da soma das duas linhas acima: a tela não soma.
  totalDueCents: 999999,
  attachment: null,
  closedAt: '2026-11-01T03:00:00.000Z',
  statusChangedAt: '2026-11-02T13:30:00.000Z',
  billedTo: { companyId: 'c1', name: 'Pagana Eventos Ltda', cnpj: '11222333000181' },
  ...over,
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/parceiro/extratos/s1']}>
        <Routes>
          <Route path="/parceiro/extratos/:id" element={<ExtratoDetalhe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

describe('ExtratoDetalhe', () => {
  beforeEach(() => {
    vi.mocked(getStatementDetail).mockReset()
    perm.monthly = true
    perm.attach = false
  })

  it('renderiza todos os campos do detalhe e usa o totalDueCents da API, sem somar', async () => {
    vi.mocked(getStatementDetail).mockResolvedValue(detail())
    renderPage()

    expect(await screen.findByRole('heading', { name: 'outubro de 2026' })).toBeInTheDocument()
    expect(vi.mocked(getStatementDetail)).toHaveBeenCalledWith('s1')
    const nav = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(nav).getByText('Início')).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Extratos' })).toHaveAttribute(
      'href',
      '/parceiro/extratos',
    )
    expect(screen.getByText(STATEMENT_STATUS_LABELS.PENDING_ATTACHMENT)).toBeInTheDocument()
    expect(screen.getByText(/Pagana Eventos Ltda · 11\.222\.333\/0001-81/)).toBeInTheDocument()

    const counts = within(screen.getByText('Check-ins').closest('[data-slot]') as HTMLElement)
    expect(counts.getByText('42')).toBeInTheDocument()
    expect(counts.getByText('Cortesias').nextSibling).toHaveTextContent('7')
    expect(counts.getByText('Exceções aprovadas').nextSibling).toHaveTextContent('3')
    expect(counts.getByText('Exceções em aberto').nextSibling).toHaveTextContent('2')

    expect(screen.getByText('Total consumido').nextSibling).toHaveTextContent(/R\$\s*1\.500,00/)
    expect(screen.getByText('Total de exceções').nextSibling).toHaveTextContent(/R\$\s*250,50/)
    expect(screen.getByText('Total devido').nextSibling).toHaveTextContent(/R\$\s*9\.999,99/)
    expect(screen.queryByText(/R\$\s*1\.750,50/)).not.toBeInTheDocument()
  })

  it.each(STATEMENT_STATUSES)('mostra o rótulo canônico do estado %s', async (status) => {
    vi.mocked(getStatementDetail).mockResolvedValue(detail({ status }))
    renderPage()
    expect(await screen.findByText(STATEMENT_STATUS_LABELS[status])).toBeInTheDocument()
  })

  it('sem canViewMonthlyHistory as contagens aparecem e os valores não', async () => {
    perm.monthly = false
    vi.mocked(getStatementDetail).mockResolvedValue(detail())
    renderPage()

    await screen.findByText('Check-ins')
    expect(screen.getByText('Exceções em aberto').nextSibling).toHaveTextContent('2')
    expect(screen.queryByText('Total consumido')).not.toBeInTheDocument()
    expect(screen.queryByText('Total devido')).not.toBeInTheDocument()
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
    expect(screen.getByText(TOTALS_REQUIRE_ADMIN)).toBeInTheDocument()
  })

  it('com as flags nenhum texto de restrição é renderizado', async () => {
    perm.attach = true
    vi.mocked(getStatementDetail).mockResolvedValue(detail())
    renderPage()
    await screen.findByText('Check-ins')
    expect(screen.queryByText(TOTALS_REQUIRE_ADMIN)).not.toBeInTheDocument()
    expect(screen.queryByText(ATTACH_REQUIRES_ADMIN)).not.toBeInTheDocument()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it.each(['PENDING_ATTACHMENT', 'REJECTED'] as const)(
    'sem canAttachFilesToGav em %s: o texto do administrador e nenhum campo de arquivo',
    async (status) => {
      vi.mocked(getStatementDetail).mockResolvedValue(detail({ status }))
      renderPage()
      await screen.findByText('Check-ins')
      expect(screen.getByText(ATTACH_REQUIRES_ADMIN)).toBeInTheDocument()
      expect(document.querySelector('input[type="file"]')).toBeNull()
    },
  )

  it('contagem ausente na resposta vira "—", nunca 0; valor ausente nunca vira R$ 0,00', async () => {
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({
        quantitativeCount: undefined,
        exceptionsOpenedCount: undefined,
        consumedTotalCents: undefined as unknown as number,
      }),
    )
    renderPage()

    await screen.findByText('Cortesias')
    expect(screen.getByText('Cortesias').nextSibling).toHaveTextContent('—')
    expect(screen.getByText('Exceções em aberto').nextSibling).toHaveTextContent('—')
    expect(screen.getByText('Total consumido').nextSibling).toHaveTextContent('—')
    expect(screen.queryByText(/R\$\s*0,00/)).not.toBeInTheDocument()
  })

  it('falha no detalhe mostra o erro e "Tentar novamente" refaz a chamada', async () => {
    vi.mocked(getStatementDetail).mockRejectedValueOnce(
      httpError('statement.get', 500, { technicalMessage: 'boom' }),
    )
    vi.mocked(getStatementDetail).mockResolvedValueOnce(detail())
    renderPage()

    expect(await screen.findByText('Não foi possível carregar o extrato')).toBeInTheDocument()
    expect(screen.queryByText('Check-ins')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('Check-ins')).toBeInTheDocument()
    expect(vi.mocked(getStatementDetail)).toHaveBeenCalledTimes(2)
  })

  it('refetch que falha com o detalhe em cache mantém a página', async () => {
    vi.mocked(getStatementDetail).mockResolvedValueOnce(detail())
    const client = renderPage()
    expect(await screen.findByText('Check-ins')).toBeInTheDocument()

    vi.mocked(getStatementDetail).mockRejectedValueOnce(
      httpError('statement.get', 500, { technicalMessage: 'boom' }),
    )
    await client.invalidateQueries()
    await waitFor(() => expect(vi.mocked(getStatementDetail)).toHaveBeenCalledTimes(2))

    expect(screen.getByText('Check-ins')).toBeInTheDocument()
    expect(screen.queryByText('Não foi possível carregar o extrato')).not.toBeInTheDocument()
  })

  it('404 mostra a mensagem do dicionário de statement.get', async () => {
    vi.mocked(getStatementDetail).mockRejectedValue(
      httpError('statement.get', 404, { technicalMessage: 'nf' }),
    )
    renderPage()

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Extrato não encontrado.'),
    )
    expect(screen.getByRole('alert')).not.toHaveTextContent(/404|statement\.get/)
  })

  it('REJECTED mostra o motivo e o anexo atual; outros estados não mostram o bloco do motivo', async () => {
    vi.mocked(getStatementDetail).mockResolvedValueOnce(
      detail({
        status: 'REJECTED',
        reason: 'NF ilegível',
        attachment: { key: 'k', status: 'PRESENT', url: 'https://storage.example/nf.pdf' },
      }),
    )
    renderPage()
    expect(await screen.findByText('NF ilegível')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver nota fiscal enviada' })).toBeInTheDocument()
  })

  it('sem attachment e fora de REJECTED nada de motivo nem de anexo', async () => {
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({ status: 'SUBMITTED', attachment: null }),
    )
    renderPage()
    await screen.findByText('Check-ins')
    expect(screen.queryByText('Motivo da recusa')).not.toBeInTheDocument()
    expect(screen.queryByText('Nota fiscal')).not.toBeInTheDocument()
  })
})
