import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NotificationBell } from './NotificationBell'
import { listNotifications, markRead } from '../api/notifications-api'
import type { NotificationItem } from '../types/notification.types'
import { paganaUser, renderWithLocation } from '../../../test/renderWithProviders'

// `VITE_PARTNER_WEB` DESLIGADA: `usePartnerArea` é falso mesmo para conta de
// estabelecimento, então o sino segue as regras de sempre (GAV) e ignora o
// `links.web` do parceiro (PP-625).
vi.mock('../../../../config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../config/env')>()
  return { env: { ...actual.env, partnerWeb: false } }
})

vi.mock('../api/notifications-api', () => ({
  listNotifications: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}))

const statement: NotificationItem = {
  id: 'n-1',
  type: 'STATEMENT_REJECTED',
  title: 'NF recusada — 09/2026',
  body: 'A nota fiscal do extrato de 09/2026 foi recusada. Motivo: NF ilegível.',
  data: { statementId: 'st-1', establishmentId: 'est-1', period: '2026-09' },
  relatedEntityType: 'STATEMENT',
  relatedEntityId: 'st-1',
  links: { web: '/parceiro/extratos/st-1', app: null },
  readAt: null,
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
}

describe('NotificationBell · parceiro com a flag partnerWeb desligada', () => {
  afterEach(() => vi.clearAllMocks())

  it('o clique só marca lida: não abre o extrato do parceiro nem uma tela da GAV que a conta não alcança', async () => {
    vi.mocked(listNotifications).mockResolvedValue({
      items: [statement],
      total: 1,
      limit: 10,
      offset: 0,
      unreadCount: 1,
    })
    vi.mocked(markRead).mockResolvedValue({ ...statement, readAt: '2026-10-14T12:00:00.000Z' })
    const { location } = renderWithLocation(<NotificationBell />, {
      user: paganaUser({
        id: 'user-p',
        pagana: false,
        permissions: ['canViewPartnerStatementPage'],
        establishmentId: 'est-1',
        establishment: { id: 'est-1', name: 'Restaurante Mar' },
        notifications: { unreadCount: 1 },
      }),
      initialEntries: ['/validar'],
    })
    const ui = userEvent.setup()

    await ui.click(screen.getByRole('button', { name: /Notificações/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await ui.click(await within(dialog).findByRole('button', { name: /NF recusada/ }))

    await waitFor(() => expect(markRead).toHaveBeenCalledWith('n-1'))
    expect(location().pathname).toBe('/validar')
  })
})
