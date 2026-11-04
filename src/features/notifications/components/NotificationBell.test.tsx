import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NotificationBell } from './NotificationBell'
import { listNotifications, markAllRead, markRead } from '../api/notifications-api'
import type { NotificationItem, NotificationListResult } from '../types/notification.types'
import {
  createTestQueryClient,
  paganaUser,
  renderWithLocation,
  renderWithProviders,
} from '../../../test/renderWithProviders'
import { queryKeys } from '../../../lib/query/query-keys'

// `VITE_PARTNER_WEB` ligada: o modo parceiro usa o mesmo sinal do shell
// (`usePartnerArea`, PP-625), que exige a flag.
vi.mock('../../../../config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../config/env')>()
  return { env: { ...actual.env, partnerWeb: true } }
})

vi.mock('../api/notifications-api', () => ({
  listNotifications: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}))

function item(overrides: Partial<NotificationItem>): NotificationItem {
  return {
    id: 'n-1',
    type: 'STATEMENT_REJECTED',
    title: 'NF recusada — 09/2026',
    body: 'A nota fiscal do extrato de 09/2026 foi recusada. Motivo: NF ilegível.',
    data: { statementId: 'st-1', establishmentId: 'est-1', period: '2026-09' },
    relatedEntityType: 'STATEMENT',
    relatedEntityId: 'st-1',
    readAt: null,
    createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    ...overrides,
  }
}

function mockList(items: NotificationItem[], unreadCount = items.filter((i) => !i.readAt).length) {
  vi.mocked(listNotifications).mockImplementation(async (params = {}) => {
    const page = params.unread ? items.filter((i) => !i.readAt) : items
    return {
      items: page.slice(0, params.limit ?? page.length),
      total: page.length,
      limit: params.limit ?? 20,
      offset: 0,
      unreadCount,
    }
  })
}

function userWithUnread(unreadCount: number) {
  return paganaUser({ id: 'user-a', notifications: { unreadCount } })
}

describe('NotificationBell', () => {
  afterEach(() => vi.clearAllMocks())

  it('o botão é real: nome acessível com o contador vindo do /auth/me, e abre um painel', async () => {
    mockList([item({})], 3)
    renderWithProviders(<NotificationBell />, { user: userWithUnread(3) })

    const button = screen.getByRole('button', { name: 'Notificações, 3 não lidas' })
    expect(button).toHaveTextContent('3')

    await userEvent.setup().click(button)
    expect(await screen.findByRole('dialog', { name: 'Notificações' })).toBeInTheDocument()
  })

  it('o contador do /auth/me vale até o primeiro poll, que o substitui; o poll é de 60 s', async () => {
    mockList([], 7)
    // Como o client de produção: a semente é dado presente, e montar com ela
    // já dispara a leitura (o client de teste desliga `refetchOnMount`).
    const queryClient = createTestQueryClient()
    queryClient.setDefaultOptions({
      queries: { ...queryClient.getDefaultOptions().queries, refetchOnMount: true },
    })
    renderWithProviders(<NotificationBell />, { user: userWithUnread(2), queryClient })

    // Antes da resposta, o número do /auth/me — nunca um zero piscando.
    expect(screen.getByRole('button', { name: 'Notificações, 2 não lidas' })).toBeInTheDocument()

    expect(
      await screen.findByRole('button', { name: 'Notificações, 7 não lidas' }),
    ).toBeInTheDocument()
    expect(listNotifications).toHaveBeenCalledWith(
      { unread: true, limit: 1 },
      expect.objectContaining({ skipHealthNotification: true }),
    )

    const query = queryClient.getQueryCache().find({ queryKey: queryKeys.notifications.unread() })
    const options = query?.options as
      { refetchInterval?: number; refetchIntervalInBackground?: boolean } | undefined
    expect(options?.refetchInterval).toBe(60_000)
    expect(options?.refetchIntervalInBackground).toBe(false)
  })

  it('o poll falhando antes de qualquer resposta não zera o selo: fica o número do /auth/me', async () => {
    vi.mocked(listNotifications).mockRejectedValue(new Error('API fora'))
    const queryClient = createTestQueryClient()
    queryClient.setDefaultOptions({
      queries: { ...queryClient.getDefaultOptions().queries, refetchOnMount: true },
    })
    renderWithProviders(<NotificationBell />, { user: userWithUnread(5), queryClient })

    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.notifications.unread())?.status).toBe('error'),
    )
    expect(screen.getByRole('button', { name: 'Notificações, 5 não lidas' })).toBeInTheDocument()
  })

  it('acima de 99 o selo diz "99+"; sem não lidas não há selo nem número', async () => {
    mockList([], 120)
    const { unmount } = renderWithProviders(<NotificationBell />, { user: userWithUnread(120) })
    const button = screen.getByRole('button', { name: 'Notificações, 120 não lidas' })
    expect(button).toHaveTextContent('99+')
    unmount()

    mockList([], 0)
    renderWithProviders(<NotificationBell />, { user: userWithUnread(0) })
    const quiet = screen.getByRole('button', { name: 'Notificações, nenhuma não lida' })
    expect(quiet).toHaveTextContent('')
  })

  it('o painel lista as 10 mais recentes, com o tempo relativo e o ponto de não lida', async () => {
    const items = Array.from({ length: 12 }, (_, i) =>
      item({
        id: `n-${i}`,
        title: `Aviso ${i}`,
        readAt: i % 2 ? '2026-10-01T00:00:00.000Z' : null,
      }),
    )
    mockList(items)
    renderWithProviders(<NotificationBell />, { user: userWithUnread(6) })

    await userEvent.setup().click(screen.getByRole('button', { name: /Notificações/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })

    await within(dialog).findByText('Aviso 0')
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(10)
    expect(within(dialog).queryByText('Aviso 10')).not.toBeInTheDocument()
    expect(within(dialog).getAllByText('há 5 min').length).toBeGreaterThan(0)
    expect(within(dialog).getAllByText('Não lida')).toHaveLength(5)
    expect(listNotifications).toHaveBeenCalledWith({ limit: 10 }, expect.anything())
  })

  it('painel aberto sem nada mostra o estado vazio, não erro', async () => {
    mockList([], 0)
    renderWithProviders(<NotificationBell />, { user: userWithUnread(0) })

    await userEvent.setup().click(screen.getByRole('button', { name: /Notificações/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })

    expect(await within(dialog).findByText('Você ainda não tem notificações.')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument()
  })

  it('clicar numa não lida marca lida (otimista), navega para o destino e fecha', async () => {
    mockList([item({})], 1)
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T12:00:00.000Z' }))
    const { location } = renderWithLocation(<NotificationBell />, {
      user: userWithUnread(1),
      initialEntries: ['/'],
    })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Notificações, 1 não lida' }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await user.click(await within(dialog).findByRole('button', { name: /NF recusada — 09\/2026/ }))

    expect(markRead).toHaveBeenCalledWith('n-1')
    expect(location().pathname).toBe('/parceiros/est-1/financeiro')
    expect(location().search).toBe('?ano=2026')
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Notificações' })).not.toBeInTheDocument(),
    )
  })

  it('sem canReviewStatements, um extrato sem establishmentId só marca lida: não leva ao fechamento negado', async () => {
    mockList([item({ data: {} })], 1)
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T12:00:00.000Z' }))
    const { location } = renderWithLocation(<NotificationBell />, {
      user: userWithUnread(1),
      initialEntries: ['/vouchers'],
    })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: /Notificações/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await user.click(await within(dialog).findByRole('button', { name: /NF recusada/ }))

    expect(markRead).toHaveBeenCalledWith('n-1')
    expect(location().pathname).toBe('/vouchers')
  })

  it('com canReviewStatements o mesmo clique leva ao fechamento', async () => {
    mockList([item({ data: {} })], 1)
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T12:00:00.000Z' }))
    const { location } = renderWithLocation(<NotificationBell />, {
      user: paganaUser({
        id: 'user-a',
        permissions: ['canReviewStatements'],
        notifications: { unreadCount: 1 },
      }),
      initialEntries: ['/vouchers'],
    })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: /Notificações/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await user.click(await within(dialog).findByRole('button', { name: /NF recusada/ }))

    await waitFor(() => expect(location().pathname).toBe('/financeiro/fechamento'))
  })

  it('tipo desconhecido só marca lida: não navega', async () => {
    mockList([item({ type: 'SOMETHING_NEW', title: 'Novidade' })], 1)
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T12:00:00.000Z' }))
    const { location } = renderWithLocation(<NotificationBell />, {
      user: userWithUnread(1),
      initialEntries: ['/vouchers'],
    })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: /Notificações/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await user.click(await within(dialog).findByRole('button', { name: /Novidade/ }))

    expect(markRead).toHaveBeenCalledWith('n-1')
    expect(location().pathname).toBe('/vouchers')
  })

  it('erro ao marcar lida desfaz o otimismo: a notificação volta a não lida', async () => {
    mockList([item({ type: 'SOMETHING_NEW', title: 'Novidade' })], 1)
    vi.mocked(markRead).mockRejectedValue(new Error('falhou'))
    renderWithProviders(<NotificationBell />, { user: userWithUnread(1) })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Notificações, 1 não lida' }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await user.click(await within(dialog).findByRole('button', { name: /Novidade/ }))

    await waitFor(() => expect(markRead).toHaveBeenCalled())
    expect(
      await screen.findByRole('button', { name: 'Notificações, 1 não lida' }),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Não lida')).toBeInTheDocument()
  })

  it('"Marcar todas como lidas" manda `before` = o createdAt mais novo da lista (relógio do servidor, não do navegador)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      // O navegador está 10 min ATRASADO: o item mais novo foi criado (pelo
      // relógio do servidor) depois do "agora" local.
      vi.setSystemTime(new Date('2026-10-14T11:50:00.000Z'))
      mockList(
        [
          item({ id: 'n-2', createdAt: '2026-10-14T11:58:00.000Z' }),
          item({ id: 'n-1', createdAt: '2026-10-14T11:40:00.000Z' }),
        ],
        2,
      )
      vi.mocked(markAllRead).mockImplementation(async () => {
        mockList([item({ readAt: '2026-10-14T12:05:00.000Z' })], 0)
        return { updated: 2 }
      })
      renderWithProviders(<NotificationBell />, { user: userWithUnread(2) })
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

      await user.click(screen.getByRole('button', { name: 'Notificações, 2 não lidas' }))
      const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
      await within(dialog).findAllByText('NF recusada — 09/2026')
      await user.click(within(dialog).getByRole('button', { name: 'Marcar todas como lidas' }))

      expect(markAllRead).toHaveBeenCalledWith('2026-10-14T11:58:00.000Z')
      expect(
        await screen.findByRole('button', { name: 'Notificações, nenhuma não lida' }),
      ).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('abrir o painel sempre relê a lista, mesmo com ela fresca em cache: o item que o poll contou aparece', async () => {
    mockList([item({})], 1)
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.notifications.list({ limit: 10 }), {
      items: [],
      total: 0,
      limit: 10,
      offset: 0,
      unreadCount: 0,
    })
    renderWithProviders(<NotificationBell />, { user: userWithUnread(1), queryClient })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Notificações, 1 não lida' }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })

    expect(await within(dialog).findByText('NF recusada — 09/2026')).toBeInTheDocument()
  })

  it('uma leitura do painel cancelada (por uma marcação) não escreve o selo quando a resposta velha chega', async () => {
    let resolveStale: (value: NotificationListResult) => void = () => {}
    vi.mocked(listNotifications).mockReturnValueOnce(
      new Promise<NotificationListResult>((resolve) => {
        resolveStale = resolve
      }),
    )
    mockList([], 0)
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.notifications.unread(), 2)
    renderWithProviders(<NotificationBell />, { user: userWithUnread(2), queryClient })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Notificações, 2 não lidas' }))
    await screen.findByRole('dialog', { name: 'Notificações' })

    await queryClient.cancelQueries({ queryKey: queryKeys.notifications.list({ limit: 10 }) })
    queryClient.setQueryData(queryKeys.notifications.unread(), 1)
    resolveStale({ items: [], total: 0, limit: 10, offset: 0, unreadCount: 9 })
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(queryClient.getQueryData(queryKeys.notifications.unread())).toBe(1)
  })

  it('"Marcar todas" segue o selo, não a lista em cache: com a releitura em voo, o botão já vale', async () => {
    vi.mocked(listNotifications).mockReturnValue(new Promise(() => {}))
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.notifications.list({ limit: 10 }), {
      items: [item({ readAt: '2026-10-14T12:00:00.000Z' })],
      total: 1,
      limit: 10,
      offset: 0,
      unreadCount: 0,
    })
    queryClient.setQueryData(queryKeys.notifications.unread(), 3)
    renderWithProviders(<NotificationBell />, { user: userWithUnread(3), queryClient })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Notificações, 3 não lidas' }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })

    expect(within(dialog).getByRole('button', { name: 'Marcar todas como lidas' })).toBeEnabled()
  })

  it('"Marcar todas" fica desligado sem a lista carregada: sem `before`, o servidor marcaria tudo', async () => {
    vi.mocked(listNotifications).mockImplementation(async (params = {}) => {
      if (params.limit === 10) throw new Error('falhou')
      return { items: [], total: 3, limit: 1, offset: 0, unreadCount: 3 }
    })
    renderWithProviders(<NotificationBell />, { user: userWithUnread(3) })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: /Notificações, 3 não lidas/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await within(dialog).findByRole('button', { name: 'Tentar de novo' })

    expect(within(dialog).getByRole('button', { name: 'Marcar todas como lidas' })).toBeDisabled()
  })

  it('um poll que chega com a marcação no ar não desfaz o otimista do selo', async () => {
    mockList([item({})], 1)
    let finishPatch: (value: NotificationItem) => void = () => {}
    vi.mocked(markRead).mockReturnValue(
      new Promise<NotificationItem>((resolve) => {
        finishPatch = resolve
      }),
    )
    const queryClient = createTestQueryClient()
    renderWithProviders(<NotificationBell />, { user: userWithUnread(1), queryClient })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Notificações, 1 não lida' }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await user.click(await within(dialog).findByRole('button', { name: /NF recusada/ }))
    await waitFor(() => expect(queryClient.getQueryData(queryKeys.notifications.unread())).toBe(0))

    // O servidor ainda conta 1 (o PATCH não voltou): o poll não pode trazer o 1 de volta.
    await queryClient.refetchQueries({ queryKey: queryKeys.notifications.unread() })

    expect(queryClient.getQueryData(queryKeys.notifications.unread())).toBe(0)
    // Fecha o PATCH: o contador de marcações no ar é do módulo.
    await act(async () => finishPatch(item({ readAt: '2026-10-14T12:01:00.000Z' })))
  })

  it('"Marcar todas" fica desligado com a lista vazia: sem item visto não há `before`', async () => {
    vi.mocked(listNotifications).mockReturnValue(new Promise(() => {}))
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.notifications.list({ limit: 10 }), {
      items: [],
      total: 0,
      limit: 10,
      offset: 0,
      unreadCount: 0,
    })
    queryClient.setQueryData(queryKeys.notifications.unread(), 1)
    renderWithProviders(<NotificationBell />, { user: userWithUnread(1), queryClient })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Notificações, 1 não lida' }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })

    expect(within(dialog).getByRole('button', { name: 'Marcar todas como lidas' })).toBeDisabled()
  })

  it('"Marcar todas" vale com não lida na lista mesmo com o selo em 0 (selo atrasado)', async () => {
    mockList([item({})], 1)
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.notifications.unread(), 0)
    vi.mocked(listNotifications).mockImplementation(async (params = {}) => ({
      items: params.limit === 10 ? [item({})] : [],
      total: 1,
      limit: params.limit ?? 10,
      offset: 0,
      unreadCount: 1,
    }))
    renderWithProviders(<NotificationBell />, { user: userWithUnread(0), queryClient })
    // O selo fica em 0 (o poll trouxe 0 enquanto uma marcação estava no ar).
    queryClient.setQueryData(queryKeys.notifications.unread(), 0)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Notificações/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await within(dialog).findByText('NF recusada — 09/2026')
    queryClient.setQueryData(queryKeys.notifications.unread(), 0)

    expect(
      await within(dialog).findByRole('button', { name: 'Marcar todas como lidas' }),
    ).toBeEnabled()
  })

  it('reabrir o painel com a lista em cache (ainda fresca) não baixa o selo que o poll subiu', async () => {
    // A releitura ao abrir ainda não voltou: só o cache velho (4) existe.
    vi.mocked(listNotifications).mockReturnValue(new Promise(() => {}))
    const queryClient = createTestQueryClient()
    // A lista do painel ficou em cache com 4 não lidas; o poll, DEPOIS,
    // viu uma nova e pôs o selo em 5.
    queryClient.setQueryData(queryKeys.notifications.list({ limit: 10 }), {
      items: [item({})],
      total: 1,
      limit: 10,
      offset: 0,
      unreadCount: 4,
    })
    await new Promise((resolve) => setTimeout(resolve, 5))
    queryClient.setQueryData(queryKeys.notifications.unread(), 5)
    renderWithProviders(<NotificationBell />, { user: userWithUnread(5), queryClient })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Notificações, 5 não lidas' }))
    await screen.findByRole('dialog', { name: 'Notificações' })

    expect(screen.getByRole('button', { name: 'Notificações, 5 não lidas' })).toBeInTheDocument()
  })

  it('"Marcar todas" não zera o selo por decreto: o que chegou depois da abertura segue contado', async () => {
    const later = new Date(Date.now() + 60 * 60_000).toISOString()
    const older = item({ id: 'n-old' })
    const newer = item({ id: 'n-new', title: 'Chegou depois', createdAt: later })
    mockList([older, newer], 2)
    // O servidor só marca o que `before` alcança; a releitura mostra o novo pendente.
    vi.mocked(markAllRead).mockImplementation(async () => {
      mockList([{ ...older, readAt: '2026-10-14T12:05:00.000Z' }, newer], 1)
      return { updated: 1 }
    })
    renderWithProviders(<NotificationBell />, { user: userWithUnread(2) })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Notificações, 2 não lidas' }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await within(dialog).findByText('Chegou depois')
    await user.click(within(dialog).getByRole('button', { name: 'Marcar todas como lidas' }))

    await waitFor(() => expect(markAllRead).toHaveBeenCalled())
    expect(
      await screen.findByRole('button', { name: 'Notificações, 1 não lida' }),
    ).toBeInTheDocument()
  })

  it('erro ao carregar a lista mostra a mensagem e "Tentar de novo" relê', async () => {
    vi.mocked(listNotifications).mockImplementation(async (params = {}) => {
      if (params.limit === 10) throw new Error('falhou')
      return { items: [], total: 0, limit: 1, offset: 0, unreadCount: 1 }
    })
    renderWithProviders(<NotificationBell />, { user: userWithUnread(1) })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: /Notificações/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    expect(
      await within(dialog).findByText('Não foi possível carregar as notificações.'),
    ).toBeInTheDocument()

    mockList([item({})], 1)
    await user.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }))
    expect(await within(dialog).findByText('NF recusada — 09/2026')).toBeInTheDocument()
  })

  it('Esc fecha o painel e "Ver todas" leva a /notificacoes', async () => {
    mockList([item({})], 1)
    const { location } = renderWithLocation(<NotificationBell />, {
      user: userWithUnread(1),
      initialEntries: ['/'],
    })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: /Notificações/ }))
    expect(await screen.findByRole('dialog', { name: 'Notificações' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Notificações' })).not.toBeInTheDocument(),
    )

    await user.click(screen.getByRole('button', { name: /Notificações/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await user.click(within(dialog).getByRole('link', { name: 'Ver todas' }))
    expect(location().pathname).toBe('/notificacoes')
  })

  it('dois usuários não veem os itens um do outro: trocar a sessão limpa o cache', async () => {
    const queryClient = createTestQueryClient()
    mockList([item({ id: 'a-1', title: 'Só da Ana' })], 1)
    const first = renderWithProviders(<NotificationBell />, {
      user: paganaUser({ id: 'user-a', notifications: { unreadCount: 1 } }),
      queryClient,
    })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Notificações/ }))
    expect(await screen.findByText('Só da Ana')).toBeInTheDocument()
    first.unmount()

    // O que o AuthContext faz ao sair / entrar outra conta.
    queryClient.clear()
    mockList([item({ id: 'b-1', title: 'Só do Bruno' })], 1)
    renderWithProviders(<NotificationBell />, {
      user: paganaUser({ id: 'user-b', notifications: { unreadCount: 1 } }),
      queryClient,
    })
    await user.click(screen.getByRole('button', { name: /Notificações/ }))
    expect(await screen.findByText('Só do Bruno')).toBeInTheDocument()
    expect(screen.queryByText('Só da Ana')).not.toBeInTheDocument()
  })
})

describe('NotificationBell · contexto de parceiro (PP-625)', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  })

  const partnerUser = (unreadCount: number) =>
    paganaUser({
      id: 'user-p',
      pagana: false,
      permissions: ['canViewPartnerStatementPage'],
      establishmentId: 'est-1',
      establishment: { id: 'est-1', name: 'Restaurante Mar' },
      notifications: { unreadCount },
    })

  const partnerItem = (overrides: Partial<NotificationItem> = {}) =>
    item({
      links: { web: '/parceiro/extratos/st-1', app: null },
      ...overrides,
    })

  async function openAndClick(name: RegExp, user = partnerUser(1), initial = '/parceiro/validar') {
    const result = renderWithLocation(<NotificationBell />, {
      user,
      initialEntries: [initial],
    })
    const ui = userEvent.setup()
    await ui.click(screen.getByRole('button', { name: /Notificações/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notificações' })
    await ui.click(await within(dialog).findByRole('button', { name }))
    return result
  }

  it('conta de parceiro lida só do token (sem /auth/me ainda) já abre o extrato do parceiro', async () => {
    mockList([item({ relatedEntityId: 'st-5' })], 1)
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T12:00:00.000Z' }))
    const { location } = await openAndClick(
      /NF recusada/,
      paganaUser({
        id: 'user-p',
        pagana: false,
        permissions: ['canViewPartnerStatementPage'],
        establishmentId: 'est-1',
        notifications: { unreadCount: 1 },
      }),
    )

    await waitFor(() => expect(location().pathname).toBe('/parceiro/extratos/st-5'))
  })

  it('mostra o contador do estabelecimento e abre o painel', async () => {
    mockList([partnerItem()], 4)
    renderWithProviders(<NotificationBell />, { user: partnerUser(4) })
    expect(screen.getByRole('button', { name: 'Notificações, 4 não lidas' })).toHaveTextContent('4')
  })

  it('o clique marca lida e abre o extrato de links.web, sem passar pela GAV', async () => {
    mockList([partnerItem()], 1)
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T12:00:00.000Z' }))
    const { location } = await openAndClick(/NF recusada/)

    expect(markRead).toHaveBeenCalledWith('n-1')
    await waitFor(() => expect(location().pathname).toBe('/parceiro/extratos/st-1'))
  })

  it('a API sem links (anterior ao PP-627) abre o extrato pela entidade relacionada', async () => {
    mockList([item({ relatedEntityId: 'st-5' })], 1)
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T12:00:00.000Z' }))
    const { location } = await openAndClick(/NF recusada/)

    await waitFor(() => expect(location().pathname).toBe('/parceiro/extratos/st-5'))
  })

  it('exceção julgada sem extrato resolvido vai à lista de extratos, não a /excecoes', async () => {
    mockList(
      [
        item({
          type: 'EXCEPTION_ADJUDICATED',
          title: 'Exceção 123456 aprovada',
          relatedEntityType: 'EXCEPTION',
          relatedEntityId: 'ex-1',
          links: { web: '/parceiro/extratos', app: null },
        }),
      ],
      1,
    )
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T12:00:00.000Z' }))
    const { location } = await openAndClick(/Exceção 123456/)

    await waitFor(() => expect(location().pathname).toBe('/parceiro/extratos'))
  })

  it('marcar como lida zera o ponto do item e o contador, sem recarregar', async () => {
    const items = [partnerItem()]
    mockList(items, 1)
    vi.mocked(markRead).mockImplementation(async () => {
      items[0] = { ...items[0], readAt: '2026-10-14T12:00:00.000Z' }
      mockList(items, 0)
      return items[0]
    })
    await openAndClick(/NF recusada/)

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Notificações, nenhuma não lida' })).toBeInTheDocument(),
    )
  })

  it('o poll de 60 s só roda com a aba visível', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockList([], 1)
    const queryClient = createTestQueryClient()
    queryClient.setDefaultOptions({
      queries: { ...queryClient.getDefaultOptions().queries, refetchOnMount: true },
    })
    renderWithProviders(<NotificationBell />, { user: partnerUser(1), queryClient })
    await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(1))

    // Aba oculta: o minuto passa e nada é pedido.
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000)
    })
    expect(listNotifications).toHaveBeenCalledTimes(1)

    // Aba visível de novo: o poll volta.
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000)
    })
    expect(vi.mocked(listNotifications).mock.calls.length).toBeGreaterThan(1)
  })
})

