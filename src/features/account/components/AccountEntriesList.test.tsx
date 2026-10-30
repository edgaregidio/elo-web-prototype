import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountEntriesList } from './AccountEntriesList'
import { listAccountEntries } from '../api/account-api'
import type { AccountEntry } from '../types/account.types'
import { httpError } from '../../../lib/errors'

vi.mock('../api/account-api', () => ({ listAccountEntries: vi.fn() }))

const entry = (over: Partial<AccountEntry> = {}): AccountEntry => ({
  id: 'e1',
  occurredAt: '2026-10-05T15:00:00.000Z',
  period: '2026-10',
  direction: 'CREDIT',
  kind: 'VOUCHER_CONSUMED',
  amountCents: 5000,
  quantity: 1,
  quantitative: false,
  balanceAfterCents: 12000,
  note: null,
  createdByUserId: null,
  voucher: { id: 'v1', code: 'ABC123' },
  exception: null,
  statement: null,
  ...over,
})
const page = (items: AccountEntry[], total = items.length, offset = 0) =>
  ({ items, total, limit: 30, offset }) as never

function renderList(showValues = true, period = '2026-10') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const ui = (p: string) => (
    <QueryClientProvider client={client}>
      <AccountEntriesList establishmentId="e1" period={p} showValues={showValues} />
    </QueryClientProvider>
  )
  const view = render(ui(period))
  return { ...view, rerenderPeriod: (p: string) => view.rerender(ui(p)) }
}

beforeEach(() => vi.mocked(listAccountEntries).mockReset())

describe('AccountEntriesList', () => {
  it('lista de 30 em 30 com period/limit/offset e pagina pelo servidor', async () => {
    vi.mocked(listAccountEntries).mockResolvedValue(page([entry()], 65))
    renderList()
    await screen.findByText(/ABC123/)
    expect(vi.mocked(listAccountEntries)).toHaveBeenCalledWith('e1', {
      period: '2026-10',
      limit: 30,
      offset: 0,
    })
    expect(screen.getByText('65')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /próxima|next/i }))
    await waitFor(() =>
      expect(vi.mocked(listAccountEntries)).toHaveBeenLastCalledWith('e1', {
        period: '2026-10',
        limit: 30,
        offset: 30,
      }),
    )
  })

  it('valor com sinal da direção, saldo após e "Cortesia" para linha quantitativa', async () => {
    vi.mocked(listAccountEntries).mockResolvedValue(
      page([
        entry({ id: 'a', direction: 'CREDIT', amountCents: 5000, balanceAfterCents: 12000 }),
        entry({
          id: 'b',
          direction: 'DEBIT',
          kind: 'STATEMENT_PAID',
          amountCents: 3000,
          balanceAfterCents: 9000,
          voucher: null,
        }),
        entry({ id: 'c', quantitative: true, amountCents: 0, balanceAfterCents: 9000 }),
      ]),
    )
    renderList()
    await screen.findByText('Cortesia')
    const rows = document.querySelectorAll('tbody tr')
    expect(rows[0]).toHaveTextContent(/\+R\$\s*50,00/)
    expect(rows[0]).toHaveTextContent(/R\$\s*120,00/)
    expect(rows[1]).toHaveTextContent(/-R\$\s*30,00|R\$\s*-30,00/)
    expect(rows[2]).toHaveTextContent('Cortesia')
    expect(rows[2]).not.toHaveTextContent(/R\$\s*0,00/)
  })

  it('voucher sem code é identificado por casal e benefício', async () => {
    vi.mocked(listAccountEntries).mockResolvedValue(
      page([entry({ voucher: { id: 'v1', beneficiaryName: 'Ana e Bia', benefitName: 'Jantar' } })]),
    )
    renderList()
    expect(await screen.findByText(/Ana e Bia · Jantar/)).toBeInTheDocument()
  })

  it('balanceAfterCents ausente mostra "—", nunca R$ 0,00', async () => {
    vi.mocked(listAccountEntries).mockResolvedValue(page([entry({ balanceAfterCents: undefined })]))
    renderList()
    await screen.findByText(/ABC123/)
    const cells = document.querySelectorAll('tbody tr td')
    expect(cells[3]).toHaveTextContent('—')
    expect(document.body.textContent).not.toMatch(/R\$\s*0,00/)
  })

  it('sem showValues não há colunas de dinheiro', async () => {
    vi.mocked(listAccountEntries).mockResolvedValue(page([entry()]))
    renderList(false)
    await screen.findByText(/ABC123/)
    expect(screen.queryByText('Valor')).not.toBeInTheDocument()
    expect(screen.queryByText('Saldo após')).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/R\$/)
  })

  it('vazio mostra "Nenhum lançamento neste mês."', async () => {
    vi.mocked(listAccountEntries).mockResolvedValue(page([]))
    renderList()
    expect(await screen.findByText('Nenhum lançamento neste mês.')).toBeInTheDocument()
  })

  it('erro mostra a mensagem do dicionário e "Tentar de novo" refaz a chamada', async () => {
    vi.mocked(listAccountEntries).mockRejectedValueOnce(
      httpError('account.entries', 403, { technicalMessage: 'x' }),
    )
    vi.mocked(listAccountEntries).mockResolvedValueOnce(page([entry()]))
    renderList()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A conta do parceiro não está disponível para o seu perfil.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText(/ABC123/)).toBeInTheDocument()
  })

  it('FORBIDDEN_ESTABLISHMENT vence o 403 genérico', async () => {
    vi.mocked(listAccountEntries).mockRejectedValueOnce(
      httpError('account.entries', 403, {
        technicalMessage: 'x',
        code: 'FORBIDDEN_ESTABLISHMENT',
      }),
    )
    renderList()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Você não tem acesso a esse estabelecimento.',
    )
  })

  it('trocar o período volta à primeira página (não pede offset além do novo total)', async () => {
    vi.mocked(listAccountEntries).mockResolvedValue(page([entry()], 65))
    const { rerenderPeriod } = renderList()
    await screen.findByText(/ABC123/)
    fireEvent.click(screen.getByRole('button', { name: /próxima|next/i }))
    await waitFor(() =>
      expect(vi.mocked(listAccountEntries)).toHaveBeenLastCalledWith('e1', {
        period: '2026-10',
        limit: 30,
        offset: 30,
      }),
    )
    rerenderPeriod('2026-09')
    await waitFor(() =>
      expect(vi.mocked(listAccountEntries)).toHaveBeenLastCalledWith('e1', {
        period: '2026-09',
        limit: 30,
        offset: 0,
      }),
    )
  })
})
