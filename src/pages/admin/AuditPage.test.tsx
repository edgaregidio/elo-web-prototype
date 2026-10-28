import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../test/renderWithProviders'
import { AuditPage } from './AuditPage'
import { listAudit } from '../../features/audit/api/audit-api'
import { listSecurityEvents } from '../../features/audit/api/security-events-api'
import { getUser } from '../../features/users/api/users-api'
import {
  getEstablishment,
  listEstablishments,
} from '../../features/establishments/api/establishments-api'
import { getVoucher, listVouchers } from '../../features/vouchers/api/vouchers-api'

vi.mock('../../features/audit/api/audit-api', () => ({ listAudit: vi.fn() }))
vi.mock('../../features/audit/api/security-events-api', () => ({ listSecurityEvents: vi.fn() }))
vi.mock('../../features/users/api/users-api', () => ({ getUser: vi.fn() }))
vi.mock('../../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(),
  getEstablishment: vi.fn(),
}))
vi.mock('../../features/vouchers/api/vouchers-api', () => ({
  listVouchers: vi.fn(),
  getVoucher: vi.fn(),
}))

const mockListAudit = vi.mocked(listAudit)
const mockListSecurityEvents = vi.mocked(listSecurityEvents)

function page<T>(items: T[] = []) {
  return { items, total: items.length, limit: 50, offset: 0 }
}

afterEach(() => vi.clearAllMocks())

describe('AuditPage — abas por permissão', () => {
  it('as duas flags mostram as duas abas, Trilha ativa por padrão', async () => {
    mockListAudit.mockResolvedValue(page())
    renderWithProviders(<AuditPage />, {
      user: paganaUser({ permissions: ['canViewAudit', 'canViewSecurityEvents'] }),
    })

    expect(await screen.findByRole('tab', { name: 'Trilha' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('tab', { name: 'Segurança' })).toBeInTheDocument()
  })

  it('só canViewAudit: nenhuma aba Segurança', async () => {
    mockListAudit.mockResolvedValue(page())
    renderWithProviders(<AuditPage />, { user: paganaUser({ permissions: ['canViewAudit'] }) })

    await screen.findByRole('tab', { name: 'Trilha' })
    expect(screen.queryByRole('tab', { name: 'Segurança' })).not.toBeInTheDocument()
    expect(mockListSecurityEvents).not.toHaveBeenCalled()
  })

  it('só canViewSecurityEvents: Segurança ativa, sem aba Trilha', async () => {
    mockListSecurityEvents.mockResolvedValue(page())
    renderWithProviders(<AuditPage />, {
      user: paganaUser({ permissions: ['canViewSecurityEvents'] }),
    })

    expect(await screen.findByRole('tab', { name: 'Segurança' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.queryByRole('tab', { name: 'Trilha' })).not.toBeInTheDocument()
    expect(mockListAudit).not.toHaveBeenCalled()
  })

  it('sem nenhuma das duas, redireciona (não renderiza a página)', async () => {
    renderWithProviders(<AuditPage />, { user: paganaUser({ permissions: [] }) })

    await waitFor(() => {
      expect(screen.queryByText('Auditoria')).not.toBeInTheDocument()
    })
    expect(mockListAudit).not.toHaveBeenCalled()
    expect(mockListSecurityEvents).not.toHaveBeenCalled()
  })
})

describe('AuditPage — aba Trilha', () => {
  it('filtros de entidade/id/período vão pra query de GET /audit', async () => {
    mockListAudit.mockResolvedValue(page())
    renderWithProviders(<AuditPage />, { user: paganaUser({ permissions: ['canViewAudit'] }) })

    await waitFor(() => expect(mockListAudit).toHaveBeenCalled())

    await userEvent.click(screen.getByRole('button', { name: /Filtros/i }))
    await userEvent.type(screen.getByLabelText('Id do objeto'), 'v-123')
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }))

    await waitFor(() =>
      expect(mockListAudit).toHaveBeenLastCalledWith(
        expect.objectContaining({ entityId: 'v-123' }),
      ),
    )
  })

  it('ação em pt-BR e payload mascarado aparecem na linha', async () => {
    mockListAudit.mockResolvedValue(
      page([
        {
          id: 'a1',
          entity: 'Voucher',
          entityId: 'v-1',
          action: 'voucher.issued',
          actorUserId: null,
          payload: { recipientEmail: 'maria@exemplo.test' },
          occurredAt: '2026-10-01T12:00:00.000Z',
        },
      ]),
    )
    renderWithProviders(<AuditPage />, { user: paganaUser({ permissions: ['canViewAudit'] }) })

    expect(await screen.findByText('Voucher emitido')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Ver payload'))
    expect(screen.queryByText(/maria@exemplo\.test/)).not.toBeInTheDocument()
    expect(screen.getByText(/ma\*+/)).toBeInTheDocument()
  })

  it('o objeto só vira link com o requisito da página de destino', async () => {
    const row = {
      id: 'a1',
      entity: 'Voucher',
      entityId: 'v-123456789',
      action: 'voucher.issued',
      actorUserId: null,
      payload: {},
      occurredAt: '2026-10-01T12:00:00.000Z',
    }
    mockListAudit.mockResolvedValue(page([row]))
    const { unmount } = renderWithProviders(<AuditPage />, {
      user: paganaUser({ permissions: ['canViewAudit'] }),
    })
    expect(await screen.findByText('Voucher · v-123456')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Voucher · v-123456' })).not.toBeInTheDocument()
    unmount()

    renderWithProviders(<AuditPage />, {
      user: paganaUser({ permissions: ['canViewAudit', 'canReadQrCodeAndCode'] }),
    })
    expect(await screen.findByRole('link', { name: 'Voucher · v-123456' })).toHaveAttribute(
      'href',
      '/vouchers/v-123456789',
    )
  })
})

describe('AuditPage — aba Segurança', () => {
  it('filtro de tipo vai pra query de GET /security-events', async () => {
    mockListSecurityEvents.mockResolvedValue(page())
    renderWithProviders(<AuditPage />, {
      user: paganaUser({ permissions: ['canViewSecurityEvents'] }),
    })

    await waitFor(() => expect(mockListSecurityEvents).toHaveBeenCalled())

    await userEvent.click(screen.getByRole('button', { name: /Filtros/i }))
    await userEvent.click(screen.getByLabelText('Tipo'))
    await userEvent.click(await screen.findByRole('option', { name: 'Assinatura inválida' }))
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }))

    await waitFor(() =>
      expect(mockListSecurityEvents).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: 'SIGNATURE_FAILURE' }),
      ),
    )
  })

  it('SIGNATURE_FAILURE tem destaque, e o voucher linka pro voucher', async () => {
    mockListSecurityEvents.mockResolvedValue(
      page([
        {
          id: 's1',
          type: 'SIGNATURE_FAILURE',
          voucherId: 'v-9',
          establishmentId: null,
          validationEventId: null,
          details: null,
          occurredAt: '2026-10-01T12:00:00.000Z',
        },
      ]),
    )
    const { unmount } = renderWithProviders(<AuditPage />, {
      user: paganaUser({ permissions: ['canViewSecurityEvents', 'canReadQrCodeAndCode'] }),
    })

    const link = await screen.findByRole('link', { name: /v-9/ })
    expect(link).toHaveAttribute('href', '/vouchers/v-9')
    expect(screen.getByText('Assinatura inválida')).toBeInTheDocument()
    unmount()

    // Sem o requisito de /vouchers: o id aparece, sem link para um beco sem saída.
    renderWithProviders(<AuditPage />, {
      user: paganaUser({ permissions: ['canViewSecurityEvents'] }),
    })
    expect(await screen.findByText('v-9')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /v-9/ })).not.toBeInTheDocument()
  })
})

describe('AuditPage — AC8: nenhuma chamada sem permissão', () => {
  const securityEvent = {
    id: 's1',
    type: 'DUPLICATE_USE_ATTEMPT' as const,
    voucherId: 'v-9',
    establishmentId: 'est-1',
    validationEventId: null,
    details: null,
    occurredAt: '2026-10-01T12:00:00.000Z',
  }

  it('Trilha sem canManageUsers: ator vira "Usuário da operação", sem GET /users/{id}', async () => {
    mockListAudit.mockResolvedValue(
      page([
        {
          id: 'a1',
          entity: 'Voucher',
          entityId: 'v1',
          action: 'voucher.consumed',
          actorUserId: 'u1',
          payload: {},
          occurredAt: '2026-10-01T12:00:00.000Z',
        },
      ]),
    )
    renderWithProviders(<AuditPage />, { user: paganaUser({ permissions: ['canViewAudit'] }) })

    expect(await screen.findByText('Usuário da operação')).toBeInTheDocument()
    expect(vi.mocked(getUser)).not.toHaveBeenCalled()
  })

  it('Segurança só com canViewSecurityEvents (TENANT_ADMIN): sem pickers nem GET de estabelecimento/voucher', async () => {
    mockListSecurityEvents.mockResolvedValue(page([securityEvent]))
    renderWithProviders(<AuditPage />, {
      user: paganaUser({ permissions: ['canViewSecurityEvents'] }),
    })

    expect(await screen.findByText('Tentativa de reuso')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Filtros/i }))
    expect(screen.getByLabelText('Tipo')).toBeInTheDocument()
    expect(screen.queryByLabelText('Estabelecimento')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Voucher (código)')).not.toBeInTheDocument()
    expect(vi.mocked(listEstablishments)).not.toHaveBeenCalled()
    expect(vi.mocked(getEstablishment)).not.toHaveBeenCalled()
    expect(vi.mocked(listVouchers)).not.toHaveBeenCalled()
    expect(vi.mocked(getVoucher)).not.toHaveBeenCalled()
  })

  it('Segurança com as flags de leitura: pickers aparecem e o estabelecimento ganha nome', async () => {
    mockListSecurityEvents.mockResolvedValue(page([securityEvent]))
    vi.mocked(getEstablishment).mockResolvedValue({ id: 'est-1', name: 'Boi na Brasa' } as never)
    renderWithProviders(<AuditPage />, {
      user: paganaUser({
        permissions: ['canViewSecurityEvents', 'canReviewStatements', 'canReadQrCodeAndCode'],
      }),
    })

    expect(await screen.findByText('Boi na Brasa')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Filtros/i }))
    expect(screen.getByLabelText('Estabelecimento')).toBeInTheDocument()
    expect(screen.getByLabelText('Voucher (código)')).toBeInTheDocument()
  })
})
