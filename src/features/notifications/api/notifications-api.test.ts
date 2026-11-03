import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  getPreferences,
  listNotifications,
  markAllRead,
  markRead,
  putPreferences,
} from './notifications-api'

vi.mock('../../../lib/api/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api/api-client')>()
  return { ...actual, apiRequest: vi.fn() }
})

describe('notificationsApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('lista com os filtros do contrato (unread, type, limit, offset)', () => {
    void listNotifications({ unread: true, limit: 10, offset: 0 })
    void listNotifications({ type: 'STATEMENT_REJECTED', unread: false, limit: 20, offset: 40 })

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/notifications?unread=true&limit=10&offset=0', {
      op: 'notification.list',
    })
    const secondUrl = vi.mocked(apiRequest).mock.calls[1][0] as string
    expect(secondUrl).toContain('/notifications?')
    expect(secondUrl).toContain('unread=false')
    expect(secondUrl).toContain('type=STATEMENT_REJECTED')
    expect(secondUrl).toContain('limit=20')
    expect(secondUrl).toContain('offset=40')
  })

  it('repassa noRenew ao apiRequest (o poll do sino, decisão D)', () => {
    vi.mocked(apiRequest).mockResolvedValue({})
    void listNotifications(
      { unread: true, limit: 1 },
      { noRenew: true, skipHealthNotification: true },
    )
    expect(apiRequest).toHaveBeenCalledWith(
      '/notifications?unread=true&limit=1',
      expect.objectContaining({ noRenew: true, skipHealthNotification: true }),
    )
  })

  it('sem filtro não põe ponto de interrogação na URL', () => {
    void listNotifications()
    expect(apiRequest).toHaveBeenCalledWith('/notifications', { op: 'notification.list' })
  })

  it('a leitura do contador vai sem o aviso de saúde: é um poll de fundo', () => {
    void listNotifications({ unread: true, limit: 1 }, { skipHealthNotification: true })
    expect(apiRequest).toHaveBeenCalledWith('/notifications?unread=true&limit=1', {
      op: 'notification.list',
      skipHealthNotification: true,
    })
  })

  it('devolve uma página vazia com unreadCount 0 quando a API não devolve corpo', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce(undefined)
    await expect(listNotifications({ limit: 10 })).resolves.toEqual({
      items: [],
      total: 0,
      limit: 10,
      offset: 0,
      unreadCount: 0,
    })
  })

  it('marca uma como lida por PATCH', () => {
    void markRead('n-1')
    expect(apiRequest).toHaveBeenCalledWith('/notifications/n-1/read', {
      op: 'notification.markRead',
      method: 'PATCH',
    })
  })

  it('marca todas como lidas por POST, sempre com `before` (sem ele o servidor marcaria a caixa inteira)', () => {
    void markAllRead('2026-10-14T12:00:00.000Z')

    expect(apiRequest).toHaveBeenCalledWith('/notifications/read-all', {
      op: 'notification.markAllRead',
      method: 'POST',
      body: { before: '2026-10-14T12:00:00.000Z' },
    })
  })

  it('lê e grava as preferências', () => {
    void getPreferences()
    void putPreferences([{ type: 'STATEMENT_APPROVED', channel: 'EMAIL', enabled: false }])

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/notifications/preferences', {
      op: 'notification.preferences',
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/notifications/preferences', {
      op: 'notification.updatePreferences',
      method: 'PUT',
      body: { items: [{ type: 'STATEMENT_APPROVED', channel: 'EMAIL', enabled: false }] },
    })
  })
})
