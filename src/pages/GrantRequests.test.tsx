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
import { ApiError } from '../lib/api/api-error'
import { getUser } from '../features/users/api/users-api'
import { notify } from '../components/@core/CustomToast'

vi.mock('../features/users/api/grant-requests-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../features/users/api/grant-requests-api')>()),
  listGrantRequests: vi.fn(),
  approveGrantRequest: vi.fn(() => Promise.resolve({})),
  rejectGrantRequest: vi.fn(() => Promise.resolve({})),
  cancelGrantRequest: vi.fn(() => Promise.resolve({})),
}))
vi.mock('../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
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
    vi.mocked(listGrantRequests).mockReset()
    vi.mocked(approveGrantRequest).mockClear()
    vi.mocked(rejectGrantRequest).mockClear()
    vi.mocked(cancelGrantRequest).mockClear()
    vi.mocked(notify.error).mockClear()
    vi.mocked(getUser).mockResolvedValue({ id: 'target', login: 'maria', name: 'Maria' } as never)
  })

  it('aprova e recusa pedidos de outra pessoa para quem tem canApproveGrantRequests', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(page([request()]))
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({
        id: 'approver',
        permissions: ['canManageUsers', 'canApproveGrantRequests'],
      }),
    })

    expect(await screen.findByText('Maria')).toBeInTheDocument()
    expect(screen.getByText(/Cobertura de férias/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Aprovar solicitação de Maria/ }))
    await waitFor(() => expect(approveGrantRequest).toHaveBeenCalledWith('r1', undefined))

    await userEvent.type(screen.getByLabelText(/Nota da decisão para Maria/), ' fora do escopo ')
    await userEvent.click(screen.getByRole('button', { name: /Recusar solicitação de Maria/ }))
    await waitFor(() => expect(rejectGrantRequest).toHaveBeenCalledWith('r1', 'fora do escopo'))
  })

  it('avisa quando a lista está truncada', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue({ ...page([request()]), total: 130 })
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({
        id: 'approver',
        permissions: ['canManageUsers', 'canApproveGrantRequests'],
      }),
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Mostrando 1 de 130')
  })

  it('refaz a lista quando a decisão volta 409, para a linha obsoleta sair', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(page([request()]))
    vi.mocked(approveGrantRequest).mockRejectedValueOnce(
      new ApiError({ message: 'já decidido', status: 409 }),
    )
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({
        id: 'approver',
        permissions: ['canManageUsers', 'canApproveGrantRequests'],
      }),
    })
    await screen.findByText('Maria')
    expect(listGrantRequests).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: /Aprovar solicitação de Maria/ }))
    await waitFor(() => expect(listGrantRequests).toHaveBeenCalledTimes(2))
  })

  it('não oferece decidir sem canApproveGrantRequests e explica como obter a flag', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(page([request()]))
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({ id: 'viewer', permissions: ['canManageUsers'] }),
    })
    await screen.findByText('Maria')
    expect(screen.queryByRole('button', { name: /Aprovar/ })).not.toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(
      /Aprovar solicitações de permissão.*superadmin Pagana/,
    )
  })

  it('não mostra o aviso de permissão para quem tem canApproveGrantRequests', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(page([request()]))
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({
        id: 'approver',
        permissions: ['canManageUsers', 'canApproveGrantRequests'],
      }),
    })
    await screen.findByText('Maria')
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('não deixa decidir o próprio pedido nem um pedido feito para a própria conta; o solicitante pode cancelar', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(
      page([
        request({ id: 'mine', requestedBy: 'approver' }),
        request({ id: 'forme', userId: 'approver' }),
      ]),
    )
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({
        id: 'approver',
        permissions: ['canManageUsers', 'canApproveGrantRequests'],
      }),
    })
    await screen.findAllByText(/Cobertura de férias/)
    expect(screen.queryByRole('button', { name: /Aprovar/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Quem pediu não decide/)).toBeInTheDocument()
    expect(screen.getByText(/Pedido para a sua conta/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
    await waitFor(() => expect(cancelGrantRequest).toHaveBeenCalledWith('mine'))
  })

  it('só mostra ações em pedidos pendentes', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(page([request({ status: 'APPROVED' })]))
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({
        id: 'approver',
        permissions: ['canManageUsers', 'canApproveGrantRequests'],
      }),
    })
    await screen.findByText('Aprovado', { selector: 'span' })
    expect(screen.queryByRole('button', { name: /Aprovar|Recusar/ })).not.toBeInTheDocument()
  })

  it('409 PERMISSION_COVERED_BY_PROFILE na aprovação diz que o perfil já cobre, não "já decidido"', async () => {
    vi.mocked(listGrantRequests).mockResolvedValue(page([request()]))
    vi.mocked(approveGrantRequest).mockRejectedValueOnce(
      new ApiError({
        message: 'covered',
        status: 409,
        code: 'PERMISSION_COVERED_BY_PROFILE',
        responseBody: {
          code: 'PERMISSION_COVERED_BY_PROFILE',
          permissions: ['canReviewStatements'],
        },
      }),
    )
    renderWithProviders(<GrantRequests />, {
      user: paganaUser({
        id: 'approver',
        permissions: ['canManageUsers', 'canApproveGrantRequests'],
      }),
    })
    await screen.findByText('Maria')
    await userEvent.click(screen.getByRole('button', { name: /Aprovar/ }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível concluir a decisão',
        expect.stringContaining('Revisar extratos'),
      ),
    )
    const message = vi.mocked(notify.error).mock.calls[0][1] as string
    expect(message).toMatch(/perfil/i)
    expect(message).not.toMatch(/já foi decidido/)
  })
})
