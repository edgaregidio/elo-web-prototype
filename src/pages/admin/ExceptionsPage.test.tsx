import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../test/renderWithProviders'
import { ExceptionsPage } from './ExceptionsPage'
import {
  listExceptions,
  type ExceptionListItem,
} from '../../features/exceptions/api/exceptions-api'

import {
  getEstablishment,
  listEstablishments,
} from '../../features/establishments/api/establishments-api'

vi.mock('../../features/exceptions/api/exceptions-api', () => ({ listExceptions: vi.fn() }))
vi.mock('../../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(),
  getEstablishment: vi.fn(),
}))

const mockListExceptions = vi.mocked(listExceptions)

function exception(over: Partial<ExceptionListItem> = {}): ExceptionListItem {
  return {
    id: 'e1',
    protocolCode: '482913',
    provisionalCode: false,
    establishment: { id: 'est-1', name: 'Churrascaria Boi na Brasa', city: 'Goiânia' },
    valueClaimedCents: 5000,
    note: 'Cliente alega voucher não funcionou.',
    attachmentKeys: [],
    status: 'OPEN',
    openedByUser: { id: 'u1', name: 'Ana Operadora' },
    openedAt: '2026-10-01T12:00:00.000Z',
    recordedAt: '2026-10-01T12:00:05.000Z',
    offline: false,
    codeDuplicated: false,
    ...over,
  }
}

function page(items: ExceptionListItem[] = []) {
  return { items, total: items.length, limit: 50, offset: 0 }
}

function render(permissions: string[] = ['canAdjudicateExceptions'], initialEntry = '/excecoes') {
  return renderWithProviders(
    <Routes>
      <Route path="/excecoes" element={<ExceptionsPage />} />
      <Route path="/excecoes/:id" element={<p>detalhe</p>} />
    </Routes>,
    { user: paganaUser({ permissions: permissions as never }), initialEntries: [initialEntry] },
  )
}

afterEach(() => vi.clearAllMocks())

describe('ExceptionsPage', () => {
  it('abertas por padrão (status=OPEN), sem precisar clicar na aba', async () => {
    mockListExceptions.mockResolvedValue(page())
    render()

    await waitFor(() =>
      expect(mockListExceptions).toHaveBeenCalledWith(expect.objectContaining({ status: 'OPEN' })),
    )
  })

  it('mês de adjudicação na aba Abertas explica por que a lista vem vazia', async () => {
    mockListExceptions.mockResolvedValue(page())
    render(['canAdjudicateExceptions'], '/excecoes?period=2026-09')

    expect(
      await screen.findByText(/O mês de adjudicação só traz exceções aprovadas ou parciais/),
    ).toBeInTheDocument()
  })

  it('mostra protocolo, estabelecimento, valor e o ícone de offline', async () => {
    mockListExceptions.mockResolvedValue(page([exception({ offline: true })]))
    render()

    expect(await screen.findByText('482913')).toBeInTheDocument()
    expect(screen.getByText('Churrascaria Boi na Brasa')).toBeInTheDocument()
    expect(screen.getByText('R$ 50,00')).toBeInTheDocument()
    expect(screen.getByLabelText('Registrada offline')).toBeInTheDocument()
  })

  it('código provisório mostra o badge', async () => {
    mockListExceptions.mockResolvedValue(page([exception({ provisionalCode: true })]))
    render()

    expect(await screen.findByText('provisório')).toBeInTheDocument()
  })

  it('trocar de aba muda o filtro de status', async () => {
    mockListExceptions.mockResolvedValue(page())
    render()
    await waitFor(() => expect(mockListExceptions).toHaveBeenCalled())

    await userEvent.click(screen.getByRole('button', { name: 'Rejeitadas' }))

    await waitFor(() =>
      expect(mockListExceptions).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'REJECTED' }),
      ),
    )
  })

  it('clicar na linha navega para /excecoes/:id', async () => {
    mockListExceptions.mockResolvedValue(page([exception({ id: 'e-42' })]))
    render()

    await userEvent.click(await screen.findByText('482913'))
    expect(await screen.findByText('detalhe')).toBeInTheDocument()
  })
})

describe('ExceptionsPage — AC8: nenhuma chamada sem permissão', () => {
  it('só canRegisterManualException: sem filtro de estabelecimento e sem GET /establishments', async () => {
    mockListExceptions.mockResolvedValue(page())
    render(['canRegisterManualException'], '/excecoes?establishment=est-1')

    await waitFor(() => expect(mockListExceptions).toHaveBeenCalled())
    await userEvent.click(screen.getByRole('button', { name: /Filtros/i }))
    expect(screen.getByLabelText('Mês de adjudicação')).toBeInTheDocument()
    expect(screen.queryByLabelText('Estabelecimento')).not.toBeInTheDocument()
    expect(vi.mocked(listEstablishments)).not.toHaveBeenCalled()
    expect(vi.mocked(getEstablishment)).not.toHaveBeenCalled()
  })

  it('com canReviewStatements o filtro de estabelecimento aparece', async () => {
    mockListExceptions.mockResolvedValue(page())
    render(['canAdjudicateExceptions', 'canReviewStatements'])

    await waitFor(() => expect(mockListExceptions).toHaveBeenCalled())
    await userEvent.click(screen.getByRole('button', { name: /Filtros/i }))
    expect(screen.getByLabelText('Estabelecimento')).toBeInTheDocument()
  })
})
