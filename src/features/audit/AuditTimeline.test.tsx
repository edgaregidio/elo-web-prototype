import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../test/renderWithProviders'
import { AuditTimeline } from './AuditTimeline'
import { listAudit } from './api/audit-api'
import { getUser } from '../users/api/users-api'
import type { AuditEntry } from './api/audit-api'

vi.mock('./api/audit-api', () => ({ listAudit: vi.fn() }))
vi.mock('../users/api/users-api', () => ({ getUser: vi.fn() }))

const mockListAudit = vi.mocked(listAudit)
const mockGetUser = vi.mocked(getUser)

function entry(over: Partial<AuditEntry> = {}): AuditEntry {
  return {
    id: 'a1',
    entity: 'Voucher',
    entityId: 'v1',
    action: 'voucher.issued',
    actorUserId: null,
    payload: {},
    occurredAt: '2026-10-01T12:00:00.000Z',
    ...over,
  }
}

function page(items: AuditEntry[]) {
  return { items, total: items.length, limit: 200, offset: 0 }
}

afterEach(() => vi.clearAllMocks())

describe('AuditTimeline', () => {
  it('consulta GET /audit pelo par entity/entityId, cronológica', async () => {
    mockListAudit.mockResolvedValue(page([]))
    renderWithProviders(<AuditTimeline entity="Voucher" entityId="v1" />)

    await waitFor(() =>
      expect(mockListAudit).toHaveBeenCalledWith(
        expect.objectContaining({ entity: 'Voucher', entityId: 'v1', sort: 'occurredAt' }),
      ),
    )
  })

  it('aceita várias entidades numa consulta só (extrato: Statement + MonthlyStatement)', async () => {
    mockListAudit.mockResolvedValue(page([]))
    renderWithProviders(<AuditTimeline entity={['Statement', 'MonthlyStatement']} entityId="s1" />)

    await waitFor(() =>
      expect(mockListAudit).toHaveBeenCalledWith(
        expect.objectContaining({ entity: ['Statement', 'MonthlyStatement'], entityId: 's1' }),
      ),
    )
    expect(mockListAudit).toHaveBeenCalledTimes(1)
  })

  it('sem eventos mostra mensagem neutra', async () => {
    mockListAudit.mockResolvedValue(page([]))
    renderWithProviders(<AuditTimeline entity="Voucher" entityId="v1" />)

    expect(await screen.findByText('Nenhum evento registrado.')).toBeInTheDocument()
  })

  it('mostra a ação em pt-BR e "Sistema" quando actorUserId é nulo', async () => {
    mockListAudit.mockResolvedValue(page([entry({ action: 'voucher.expired' })]))
    renderWithProviders(<AuditTimeline entity="Voucher" entityId="v1" />)

    expect(await screen.findByText('Voucher expirado')).toBeInTheDocument()
    expect(screen.getByText('Sistema')).toBeInTheDocument()
    expect(mockGetUser).not.toHaveBeenCalled()
  })

  it('resolve o nome do ator via GET /users/{id} quando actorUserId existe', async () => {
    mockListAudit.mockResolvedValue(
      page([entry({ action: 'voucher.consumed', actorUserId: 'u1' })]),
    )
    mockGetUser.mockResolvedValue({ id: 'u1', name: 'Ana Operadora' } as never)
    renderWithProviders(<AuditTimeline entity="Voucher" entityId="v1" />, {
      user: paganaUser({ permissions: ['canViewAudit', 'canManageUsers'] }),
    })

    expect(await screen.findByText('Ana Operadora')).toBeInTheDocument()
  })

  it('nome vazio cai para o e-mail (PP-250), como os outros rótulos de autor', async () => {
    mockListAudit.mockResolvedValue(
      page([entry({ action: 'voucher.consumed', actorUserId: 'u1' })]),
    )
    mockGetUser.mockResolvedValue({
      id: 'u1',
      name: '',
      email: 'ana@exemplo.test',
      login: 'ana.login',
    } as never)
    renderWithProviders(<AuditTimeline entity="Voucher" entityId="v1" />, {
      user: paganaUser({ permissions: ['canViewAudit', 'canManageUsers'] }),
    })

    expect(await screen.findByText('ana@exemplo.test')).toBeInTheDocument()
  })

  it('anexos do extrato aparecem em pt-BR', async () => {
    mockListAudit.mockResolvedValue(page([entry({ action: 'statement.attachment_added' })]))
    renderWithProviders(<AuditTimeline entity="Statement" entityId="s1" />)

    expect(await screen.findByText('Anexo adicionado ao extrato')).toBeInTheDocument()
  })

  it('AC8: sem canManageUsers não chama GET /users/{id} (a API responde 403)', async () => {
    mockListAudit.mockResolvedValue(
      page([entry({ action: 'voucher.consumed', actorUserId: 'u1' })]),
    )
    renderWithProviders(<AuditTimeline entity="Voucher" entityId="v1" />, {
      user: paganaUser({ permissions: ['canViewAudit'] }),
    })

    expect(await screen.findByText('Usuário da operação')).toBeInTheDocument()
    expect(mockGetUser).not.toHaveBeenCalled()
  })

  it('ação desconhecida aparece crua, sem quebrar', async () => {
    mockListAudit.mockResolvedValue(page([entry({ action: 'algo.novo' })]))
    renderWithProviders(<AuditTimeline entity="Voucher" entityId="v1" />)

    expect(await screen.findByText('algo.novo')).toBeInTheDocument()
  })

  it('payload expande e mascara chaves sensíveis', async () => {
    mockListAudit.mockResolvedValue(
      page([
        entry({
          payload: { reason: 'ADMIN_RESET', recipientEmail: 'maria@exemplo.test' },
        }),
      ]),
    )
    renderWithProviders(<AuditTimeline entity="Voucher" entityId="v1" />)

    const details = await screen.findByText('Detalhes')
    await userEvent.click(details)

    expect(screen.getByText(/ADMIN_RESET/)).toBeInTheDocument()
    expect(screen.queryByText(/maria@exemplo\.test/)).not.toBeInTheDocument()
    expect(screen.getByText(/ma\*+/)).toBeInTheDocument()
  })

  it('erro mostra alerta', async () => {
    mockListAudit.mockRejectedValue(new Error('boom'))
    renderWithProviders(<AuditTimeline entity="Voucher" entityId="v1" />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar o histórico.',
    )
  })
})
