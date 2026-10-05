import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GrantRequests } from './GrantRequests'
import { renderWithProviders, paganaUser } from '../test/renderWithProviders'
import {
  approveGrantRequest,
  cancelGrantRequest,
  listGrantRequests,
  rejectGrantRequest,
  type GrantRequest,
} from '../features/users/api/grant-requests-api'
import { getUser } from '../features/users/api/users-api'

vi.mock('../features/users/api/grant-requests-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../features/users/api/grant-requests-api')>()),
  listGrantRequests: vi.fn(),
  approveGrantRequest: vi.fn(() => Promise.resolve({})),
  rejectGrantRequest: vi.fn(() => Promise.resolve({})),
  cancelGrantRequest: vi.fn(() => Promise.resolve({})),
}))
vi.mock('../features/users/api/users-api', () => ({ getUser: vi.fn() }))

const request = (overrides: Partial<GrantRequest> = {}): GrantRequest => ({
  id: 'r1',
  userId: 'target',
  permissions: ['canReviewStatements'],
  expiresAt: '2030-01-01T12:00:00.000Z',
  justification: 'Cobertura de férias',
  requestedBy: 'requester',
  status: 'PENDING',
  decidedBy: null,
  decidedAt: null,
  decisionNote: null,
  ...overrides,
})

const page = (items: GrantRequest[]) => ({ items, total: items.length, limit: 100, offset: 0 })

describe('GrantRequests', () => {
  beforeEach(() => {
    vi.mocked(approveGrantRequest).mockClear()
    vi.mocked(rejectGrantRequest).mockClear()
    vi.mocked(cancelGrantRequest).mockClear()
    vi.mocked(getUser).mockResolvedValue({ id: 'target', login: 'maria', name: 'Maria' } as never)
  })

  it('aprova e recusa pedidos de outra pessoa para quem tem canApproveGrantRequests', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(page([request()]))
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({ id: 'approver', permissions: ['canManageUsers', 'canApproveGrantRequests'] }),
    })

    expect(await screen.findByText('Maria')).toBeInTheDocument()
    expect(screen.getByText(/Cobertura de férias/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Aprovar solicitação de Maria/ }))
    await waitFor(() => expect(approveGrantRequest).toHaveBeenCalledWith('r1'))

    await userEvent.click(screen.getByRole('button', { name: /Recusar solicitação de Maria/ }))
    await waitFor(() => expect(rejectGrantRequest).toHaveBeenCalledWith('r1'))
  })

  it('não oferece decidir sem canApproveGrantRequests', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(page([request()]))
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({ id: 'viewer', permissions: ['canManageUsers'] }),
    })
    await screen.findByText('Maria')
    expect(screen.queryByRole('button', { name: /Aprovar/ })).not.toBeInTheDocument()
  })

  it('não deixa decidir o próprio pedido nem um pedido feito para a própria conta; o solicitante pode cancelar', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(
      page([
        request({ id: 'mine', requestedBy: 'approver' }),
        request({ id: 'forme', userId: 'approver' }),
      ]),
    )
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({ id: 'approver', permissions: ['canManageUsers', 'canApproveGrantRequests'] }),
    })
    await screen.findAllByText(/Cobertura de férias/)
    expect(screen.queryByRole('button', { name: /Aprovar/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
    await waitFor(() => expect(cancelGrantRequest).toHaveBeenCalledWith('mine'))
  })

  it('só mostra ações em pedidos pendentes', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(page([request({ status: 'APPROVED' })]))
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({ id: 'approver', permissions: ['canManageUsers', 'canApproveGrantRequests'] }),
    })
    await screen.findByText('Aprovado', { selector: 'span' })
    expect(screen.queryByRole('button', { name: /Aprovar|Recusar/ })).not.toBeInTheDocument()
  })
})
