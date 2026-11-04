import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Notifications } from './Notifications'
import {
  getPreferences,
  listNotifications,
  markRead,
  putPreferences,
} from '../features/notifications/api/notifications-api'
import type {
  NotificationItem,
  NotificationPreference,
} from '../features/notifications/types/notification.types'
import { paganaUser, renderWithLocation } from '../test/renderWithProviders'

// `VITE_PARTNER_WEB` ligada: o modo parceiro (`usePartnerArea`) exige a flag.
const envState = vi.hoisted(() => ({ partnerWeb: true }))
vi.mock('../../config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../config/env')>()
  return {
    env: {
      ...actual.env,
      get partnerWeb() {
        return envState.partnerWeb
      },
    },
  }
})

vi.mock('../features/notifications/api/notifications-api', () => ({
  listNotifications: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  getPreferences: vi.fn(),
  putPreferences: vi.fn(),
}))

function item(overrides: Partial<NotificationItem>): NotificationItem {
  return {
    id: 'n-1',
    type: 'STATEMENT_REJECTED',
    title: 'NF recusada — 09/2026',
    body: 'A nota fiscal do extrato de 09/2026 foi recusada.',
    data: { establishmentId: 'est-1', period: '2026-09' },
    relatedEntityType: 'STATEMENT',
    relatedEntityId: 'st-1',
    readAt: null,
    createdAt: '2026-10-14T12:00:00.000Z',
    ...overrides,
  }
}

function mockList(items: NotificationItem[], total = items.length) {
  vi.mocked(listNotifications).mockImplementation(async (params = {}) => ({
    items,
    total,
    limit: params.limit ?? 10,
    offset: params.offset ?? 0,
    unreadCount: items.filter((i) => !i.readAt).length,
  }))
}

function pref(overrides: Partial<NotificationPreference>): NotificationPreference {
  return {
    type: 'STATEMENT_APPROVED',
    channel: 'EMAIL',
    enabled: true,
    locked: false,
    ...overrides,
  }
}

const PREFERENCES: NotificationPreference[] = [
  pref({ type: 'STATEMENT_REJECTED', channel: 'IN_APP', enabled: true, locked: true }),
  pref({ type: 'STATEMENT_REJECTED', channel: 'EMAIL', enabled: true }),
  pref({ type: 'STATEMENT_REJECTED', channel: 'PUSH', enabled: true }),
  pref({ type: 'STATEMENT_APPROVED', channel: 'IN_APP', enabled: true }),
  pref({ type: 'STATEMENT_APPROVED', channel: 'EMAIL', enabled: true }),
  pref({ type: 'STATEMENT_APPROVED', channel: 'PUSH', enabled: false }),
]

function renderPage(initialEntry = '/notificacoes') {
  return renderWithLocation(<Notifications />, {
    user: paganaUser({ id: 'user-a', notifications: { unreadCount: 1 } }),
    initialEntries: [initialEntry],
  })
}

describe('Notifications (página)', () => {
  afterEach(() => vi.clearAllMocks())

  it('lista com data, tipo, mensagem e situação; por padrão pede todas', async () => {
    mockList([
      item({}),
      item({
        id: 'n-2',
        title: 'Extrato pago — 08/2026',
        type: 'STATEMENT_PAID',
        readAt: '2026-10-01T00:00:00.000Z',
      }),
    ])
    renderPage()

    expect(await screen.findByText('NF recusada — 09/2026')).toBeInTheDocument()
    expect(screen.getByText('Extrato pago — 08/2026')).toBeInTheDocument()
    expect(screen.getAllByText('NF recusada').length).toBeGreaterThan(0)
    expect(screen.getByText('Não lida')).toBeInTheDocument()
    expect(screen.getByText('Lida')).toBeInTheDocument()
    const first = vi.mocked(listNotifications).mock.calls[0][0] ?? {}
    expect(first).toMatchObject({ limit: 10, offset: 0 })
    expect(first).not.toHaveProperty('unread')
  })

  it('o filtro rápido "Não lidas" vai para a URL e para a consulta; "Lidas" idem', async () => {
    mockList([item({})])
    const { location } = renderPage()
    await screen.findByText('NF recusada — 09/2026')

    fireEvent.click(screen.getByRole('button', { name: 'Não lidas' }))
    expect(location().search).toBe('?status=nao-lidas')
    await waitFor(() =>
      expect(vi.mocked(listNotifications).mock.calls.at(-1)?.[0]).toMatchObject({ unread: true }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Lidas' }))
    expect(location().search).toBe('?status=lidas')
    await waitFor(() =>
      expect(vi.mocked(listNotifications).mock.calls.at(-1)?.[0]).toMatchObject({ unread: false }),
    )
  })

  it('o filtro de tipo vai para a URL e para a consulta', async () => {
    mockList([item({})])
    const { location } = renderPage()
    await screen.findByText('NF recusada — 09/2026')

    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'STATEMENT_PAID' } })
    expect(location().search).toBe('?type=STATEMENT_PAID')
    await waitFor(() =>
      expect(vi.mocked(listNotifications).mock.calls.at(-1)?.[0]).toMatchObject({
        type: 'STATEMENT_PAID',
      }),
    )
  })

  it('pagina: "Próxima página" grava page=2 e pede offset=10', async () => {
    mockList(
      Array.from({ length: 10 }, (_, i) => item({ id: `n-${i}`, title: `Aviso ${i}` })),
      25,
    )
    const { location } = renderPage()
    await screen.findByText('Aviso 0')

    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    expect(new URLSearchParams(location().search).get('page')).toBe('2')
    await waitFor(() =>
      expect(vi.mocked(listNotifications).mock.calls.at(-1)?.[0]).toMatchObject({
        limit: 10,
        offset: 10,
      }),
    )
  })

  it('seleção múltipla: "Marcar como lidas" chama markRead por item selecionado', async () => {
    mockList([
      item({ id: 'n-1', title: 'Um' }),
      item({ id: 'n-2', title: 'Dois' }),
      item({ id: 'n-3', title: 'Três', readAt: '2026-10-01T00:00:00.000Z' }),
    ])
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T13:00:00.000Z' }))
    renderPage()
    const user = userEvent.setup()
    await screen.findByText('Um')

    expect(screen.queryByRole('button', { name: /Marcar como lidas/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Um' }))
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Dois' }))
    await user.click(screen.getByRole('button', { name: 'Marcar como lidas (2)' }))

    await waitFor(() => expect(markRead).toHaveBeenCalledTimes(2))
    expect(markRead).toHaveBeenCalledWith('n-1')
    expect(markRead).toHaveBeenCalledWith('n-2')
  })

  it('seleção: o que falhou ao marcar volta não lido E continua selecionado, para tentar de novo', async () => {
    mockList([item({ id: 'n-1', title: 'Um' }), item({ id: 'n-2', title: 'Dois' })])
    vi.mocked(markRead).mockImplementation(async (id: string) => {
      if (id === 'n-2') throw new Error('falhou')
      return item({ id, readAt: '2026-10-14T13:00:00.000Z' })
    })
    renderPage()
    const user = userEvent.setup()
    await screen.findByText('Um')
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Um' }))
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Dois' }))
    await user.click(screen.getByRole('button', { name: 'Marcar como lidas (2)' }))

    await waitFor(() => expect(markRead).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('checkbox', { name: 'Selecionar Dois' })).toBeChecked()
  })

  it('os filtros não ficam salvos na sessão: "Ver todas" (/notificacoes sem query) abre a caixa inteira', async () => {
    window.sessionStorage.clear()
    mockList([item({})])
    const first = renderPage('/notificacoes?status=lidas')
    await screen.findByText('NF recusada — 09/2026')
    first.unmount()

    renderPage('/notificacoes')
    await screen.findByText('NF recusada — 09/2026')
    expect(vi.mocked(listNotifications).mock.calls.at(-1)?.[0]).not.toHaveProperty('unread')
  })

  it('"Marcar como lidas (N)" desliga enquanto a marcação está no ar: um duplo clique não manda o lote duas vezes', async () => {
    mockList([item({ id: 'n-1', title: 'Um' })])
    vi.mocked(markRead).mockReturnValue(new Promise(() => {}))
    renderPage()
    const user = userEvent.setup()
    await screen.findByText('Um')
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Um' }))
    const button = screen.getByRole('button', { name: 'Marcar como lidas (1)' })
    await user.dblClick(button)

    expect(markRead).toHaveBeenCalledTimes(1)
  })

  it('marcar a seleção pelo teclado não tira o foco do checkbox (a linha não remonta)', async () => {
    mockList([item({ id: 'n-1', title: 'Um' }), item({ id: 'n-2', title: 'Dois' })])
    renderPage()
    const user = userEvent.setup()
    await screen.findByText('Um')
    const box = screen.getByRole('checkbox', { name: 'Selecionar Um' })
    box.focus()
    await user.keyboard(' ')
    expect(screen.getByRole('checkbox', { name: 'Selecionar Um' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Selecionar Um' })).toBe(box)
    expect(box).toHaveFocus()
  })

  it('"Selecionar todas" só pega as não lidas da página', async () => {
    mockList([
      item({ id: 'n-1', title: 'Um' }),
      item({ id: 'n-3', title: 'Três', readAt: '2026-10-01T00:00:00.000Z' }),
    ])
    renderPage()
    const user = userEvent.setup()
    await screen.findByText('Um')

    await user.click(
      screen.getByRole('checkbox', { name: 'Selecionar todas as não lidas da página' }),
    )
    expect(screen.getByRole('button', { name: 'Marcar como lidas (1)' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Selecionar Três' })).not.toBeInTheDocument()
  })

  it('abrir uma notificação marca lida e navega para o destino', async () => {
    mockList([item({})])
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T13:00:00.000Z' }))
    const { location } = renderPage()
    const user = userEvent.setup()
    await screen.findByText('NF recusada — 09/2026')

    await user.click(screen.getByRole('button', { name: 'Abrir NF recusada — 09/2026' }))

    expect(markRead).toHaveBeenCalledWith('n-1')
    expect(location().pathname).toBe('/parceiros/est-1/financeiro')
    expect(location().search).toBe('?ano=2026')
  })

  const PARTNER_TOKEN_USER = () =>
    paganaUser({
      id: 'partner-a',
      pagana: false,
      permissions: ['canViewPartnerStatementPage'],
      establishmentId: 'est-1',
    })

  it('conta de parceiro com a área do parceiro desligada (sem PARTNERS_READ): o extrato não ganha "Abrir"', async () => {
    envState.partnerWeb = false
    try {
      mockList([item({})])
      renderWithLocation(<Notifications />, {
        user: PARTNER_TOKEN_USER(),
        initialEntries: ['/notificacoes'],
      })
      await screen.findByText('NF recusada — 09/2026')
      expect(
        screen.queryByRole('button', { name: 'Abrir NF recusada — 09/2026' }),
      ).not.toBeInTheDocument()
    } finally {
      envState.partnerWeb = true
    }
  })

  it('conta de parceiro com a área ligada: o extrato ganha "Abrir" e leva ao extrato do parceiro', async () => {
    mockList([item({})])
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T13:00:00.000Z' }))
    const { location } = renderWithLocation(<Notifications />, {
      user: PARTNER_TOKEN_USER(),
      initialEntries: ['/notificacoes'],
    })
    await screen.findByText('NF recusada — 09/2026')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Abrir NF recusada — 09/2026' }))
    expect(location().pathname).toBe('/parceiro/extratos/st-1')
  })

  it('um limit fora de [1, 100] na URL não vai à API (que responderia 400 para sempre): é limitado, e a página fica', async () => {
    mockList([item({})])
    renderPage('/notificacoes?limit=200&page=2')
    await screen.findByText('NF recusada — 09/2026')
    expect(vi.mocked(listNotifications).mock.calls.every(([p]) => p?.limit === 100)).toBe(true)
    expect(vi.mocked(listNotifications).mock.calls.at(-1)?.[0]).toMatchObject({
      limit: 100,
      offset: 100,
    })
  })

  it('um limit negativo na URL vira 1', async () => {
    mockList([item({})])
    renderPage('/notificacoes?limit=-5')
    await screen.findByText('NF recusada — 09/2026')
    expect(vi.mocked(listNotifications).mock.calls.at(-1)?.[0]).toMatchObject({
      limit: 1,
      offset: 0,
    })
  })

  it('uma página além do fim (ex.: depois de marcar a página toda como lida) volta à última página com itens', async () => {
    const all = [item({ id: 'a', title: 'Uma' }), item({ id: 'b', title: 'Outra' })]
    vi.mocked(listNotifications).mockImplementation(async (params = {}) => {
      const offset = params.offset ?? 0
      const limit = params.limit ?? 10
      return {
        items: all.slice(offset, offset + limit),
        total: all.length,
        limit,
        offset,
        unreadCount: 2,
      }
    })
    const { location } = renderPage('/notificacoes?status=nao-lidas&page=3&limit=10')

    expect(await screen.findByText('Uma')).toBeInTheDocument()
    expect(['1', null]).toContain(new URLSearchParams(location().search).get('page'))
  })

  it('o estado vazio com filtro não diz que a caixa está vazia', async () => {
    mockList([])
    renderPage('/notificacoes?status=lidas')
    expect(await screen.findByText('Nenhuma notificação com esses filtros.')).toBeInTheDocument()
  })

  it('estado vazio tem a frase combinada; erro tem "Tentar novamente"', async () => {
    mockList([])
    const { unmount } = renderPage()
    expect(
      await screen.findByText(
        'Você ainda não tem notificações. Avisos de extratos e exceções aparecem aqui.',
      ),
    ).toBeInTheDocument()
    unmount()

    vi.mocked(listNotifications).mockRejectedValueOnce(new Error('falhou'))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
  })

  it('as abas seguem o padrão ARIA: o painel é um tabpanel nomeado pela aba e as setas trocam de aba', async () => {
    mockList([])
    vi.mocked(getPreferences).mockResolvedValue({ items: PREFERENCES })
    const { location } = renderPage()
    const user = userEvent.setup()

    const inbox = screen.getByRole('tab', { name: 'Caixa de entrada' })
    expect(screen.getByRole('tabpanel', { name: 'Caixa de entrada' })).toBeInTheDocument()
    expect(inbox).toHaveAttribute('aria-controls', screen.getByRole('tabpanel').id)

    inbox.focus()
    await user.keyboard('{ArrowRight}')
    expect(location().search).toBe('?aba=preferencias')
    expect(screen.getByRole('tab', { name: 'Preferências' })).toHaveFocus()
    expect(screen.getByRole('tabpanel', { name: 'Preferências' })).toBeInTheDocument()
  })

  describe('aba Preferências', () => {
    it('mostra a matriz tipo × canal: IN_APP bloqueado quando locked, PUSH só leitura, E-mail editável', async () => {
      mockList([])
      vi.mocked(getPreferences).mockResolvedValue({ items: PREFERENCES })
      const { location } = renderPage()
      const user = userEvent.setup()

      await user.click(screen.getByRole('tab', { name: 'Preferências' }))
      expect(location().search).toBe('?aba=preferencias')

      const locked = await screen.findByRole('switch', { name: 'NF recusada no sistema' })
      expect(locked).toBeChecked()
      expect(locked).toBeDisabled()

      const inAppFree = screen.getByRole('switch', { name: 'Extrato aprovado no sistema' })
      expect(inAppFree).toBeEnabled()

      const push = screen.getByRole('switch', { name: 'NF recusada por push' })
      expect(push).toBeChecked()
      expect(push).toBeDisabled()

      const email = screen.getByRole('switch', { name: 'Extrato aprovado por e-mail' })
      expect(email).toBeChecked()
      expect(email).toBeEnabled()
    })

    it('"Salvar" envia só o que mudou e aplica a matriz devolvida', async () => {
      mockList([])
      vi.mocked(getPreferences).mockResolvedValue({ items: PREFERENCES })
      vi.mocked(putPreferences).mockResolvedValue({
        items: PREFERENCES.map((p) =>
          p.type === 'STATEMENT_APPROVED' && p.channel === 'EMAIL' ? { ...p, enabled: false } : p,
        ),
      })
      renderPage('/notificacoes?aba=preferencias')
      const user = userEvent.setup()

      const email = await screen.findByRole('switch', { name: 'Extrato aprovado por e-mail' })
      const save = screen.getByRole('button', { name: 'Salvar preferências' })
      expect(save).toBeDisabled()

      await user.click(email)
      // Liga e desliga de novo: voltou ao que era, não conta como mudança.
      const inApp = screen.getByRole('switch', { name: 'Extrato aprovado no sistema' })
      await user.click(inApp)
      await user.click(inApp)
      expect(save).toBeEnabled()
      await user.click(save)

      await waitFor(() => expect(putPreferences).toHaveBeenCalledTimes(1))
      expect(putPreferences).toHaveBeenCalledWith([
        { type: 'STATEMENT_APPROVED', channel: 'EMAIL', enabled: false },
      ])
      await waitFor(() => expect(save).toBeDisabled())
      expect(screen.getByRole('switch', { name: 'Extrato aprovado por e-mail' })).not.toBeChecked()
    })

    it('se o salvamento falha, a matriz é relida e o rascunho fica', async () => {
      mockList([])
      vi.mocked(getPreferences).mockResolvedValue({ items: PREFERENCES })
      vi.mocked(putPreferences).mockRejectedValue(new Error('400'))
      renderPage('/notificacoes?aba=preferencias')
      const user = userEvent.setup()

      await user.click(await screen.findByRole('switch', { name: 'Extrato aprovado por e-mail' }))
      expect(getPreferences).toHaveBeenCalledTimes(1)
      await user.click(screen.getByRole('button', { name: 'Salvar preferências' }))

      await waitFor(() => expect(putPreferences).toHaveBeenCalledTimes(1))
      await waitFor(() => expect(getPreferences).toHaveBeenCalledTimes(2))
      expect(screen.getByRole('switch', { name: 'Extrato aprovado por e-mail' })).not.toBeChecked()
    })

    it('se a matriz relida marca a célula como travada, o rascunho dela cai e "Salvar" volta a desabilitar', async () => {
      mockList([])
      const lockedNow = PREFERENCES.map((p) =>
        p.type === 'STATEMENT_APPROVED' && p.channel === 'IN_APP' ? { ...p, locked: true } : p,
      )
      vi.mocked(getPreferences)
        .mockResolvedValueOnce({ items: PREFERENCES })
        .mockResolvedValue({ items: lockedNow })
      vi.mocked(putPreferences).mockRejectedValue(new Error('NOTIFICATION_PREFERENCE_LOCKED'))
      renderPage('/notificacoes?aba=preferencias')
      const user = userEvent.setup()

      await user.click(await screen.findByRole('switch', { name: 'Extrato aprovado no sistema' }))
      await user.click(screen.getByRole('button', { name: 'Salvar preferências' }))

      await waitFor(() => expect(getPreferences).toHaveBeenCalledTimes(2))
      await waitFor(() =>
        expect(screen.getByRole('switch', { name: 'Extrato aprovado no sistema' })).toBeDisabled(),
      )
      expect(screen.getByRole('switch', { name: 'Extrato aprovado no sistema' })).toBeChecked()
      expect(screen.getByRole('button', { name: 'Salvar preferências' })).toBeDisabled()
    })

    it('a aba Caixa volta à lista e some com `aba` da URL', async () => {
      mockList([item({})])
      vi.mocked(getPreferences).mockResolvedValue({ items: PREFERENCES })
      const { location } = renderPage('/notificacoes?aba=preferencias')
      const user = userEvent.setup()
      await screen.findByRole('switch', { name: 'Extrato aprovado por e-mail' })

      await user.click(screen.getByRole('tab', { name: 'Caixa de entrada' }))
      expect(location().search).toBe('')
      expect(await screen.findByText('NF recusada — 09/2026')).toBeInTheDocument()
    })

    it('erro ao carregar as preferências mostra "Tentar novamente"', async () => {
      mockList([])
      vi.mocked(getPreferences).mockRejectedValueOnce(new Error('falhou'))
      renderPage('/notificacoes?aba=preferencias')
      expect(await screen.findByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
    })
  })
})

describe('Notifications · conta de parceiro (PP-626)', () => {
  afterEach(() => vi.clearAllMocks())

  const PARTNER_TYPE_LABELS = [
    'Extrato fechado',
    'Extrato aprovado',
    'NF recusada',
    'Extrato pago',
    'Exceção decidida',
    'NF removida',
  ]
  const NOT_PARTNER_LABELS = [
    'NF recebida',
    'Voucher cancelado',
    'Pagamento confirmado',
    'Senha redefinida',
  ]

  function renderPartner(initialEntry = '/notificacoes') {
    return renderWithLocation(<Notifications />, {
      user: paganaUser({
        id: 'partner-a',
        pagana: false,
        permissions: ['canViewPartnerStatementPage'],
        establishmentId: 'est-1',
        establishment: { id: 'est-1', name: 'Restaurante Mar' },
        notifications: { unreadCount: 2 },
      }),
      initialEntries: [initialEntry],
    })
  }

  const partnerItem = (overrides: Partial<NotificationItem> = {}) =>
    item({ links: { web: '/parceiro/extratos/st-1', app: null }, ...overrides })

  it('o seletor de tipo lista só os seis tipos do estabelecimento', async () => {
    mockList([partnerItem()])
    renderPartner()
    await screen.findByText('NF recusada — 09/2026')

    const select = screen.getByLabelText('Tipo')
    const options = within(select)
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(options).toEqual(['Todos', ...PARTNER_TYPE_LABELS])
    for (const label of NOT_PARTNER_LABELS) expect(options).not.toContain(label)
  })

  it('conta de parceiro lida só do token (sem /auth/me ainda) já vê só os seis tipos', async () => {
    mockList([partnerItem()])
    renderWithLocation(<Notifications />, {
      user: paganaUser({
        id: 'partner-a',
        pagana: false,
        permissions: ['canViewPartnerStatementPage'],
        establishmentId: 'est-1',
      }),
      initialEntries: ['/notificacoes'],
    })
    await screen.findByText('NF recusada — 09/2026')
    expect(within(screen.getByLabelText('Tipo')).getAllByRole('option')).toHaveLength(7)
  })

  it('a conta central segue com os 10 tipos', async () => {
    mockList([item({})])
    renderPage()
    await screen.findByText('NF recusada — 09/2026')
    expect(within(screen.getByLabelText('Tipo')).getAllByRole('option')).toHaveLength(11)
  })

  it('filtrar por tipo vai para a URL e para a consulta', async () => {
    mockList([partnerItem()])
    const { location } = renderPartner()
    await screen.findByText('NF recusada — 09/2026')

    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'STATEMENT_PAID' } })
    expect(location().search).toBe('?type=STATEMENT_PAID')
    await waitFor(() =>
      expect(vi.mocked(listNotifications).mock.calls.at(-1)?.[0]).toMatchObject({
        type: 'STATEMENT_PAID',
      }),
    )
  })

  it('"Abrir" marca lida e vai ao extrato do parceiro (links.web)', async () => {
    mockList([partnerItem()])
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T13:00:00.000Z' }))
    const { location } = renderPartner()
    const user = userEvent.setup()
    await screen.findByText('NF recusada — 09/2026')

    await user.click(screen.getByRole('button', { name: 'Abrir NF recusada — 09/2026' }))

    expect(markRead).toHaveBeenCalledWith('n-1')
    expect(location().pathname).toBe('/parceiro/extratos/st-1')
  })

  it('marcar uma ou várias como lidas chama a API por item', async () => {
    mockList([partnerItem({ id: 'n-1', title: 'Um' }), partnerItem({ id: 'n-2', title: 'Dois' })])
    vi.mocked(markRead).mockResolvedValue(item({ readAt: '2026-10-14T13:00:00.000Z' }))
    renderPartner()
    const user = userEvent.setup()
    await screen.findByText('Um')

    await user.click(screen.getByRole('checkbox', { name: 'Selecionar todas as não lidas da página' }))
    await user.click(screen.getByRole('button', { name: 'Marcar como lidas (2)' }))

    await waitFor(() => expect(markRead).toHaveBeenCalledTimes(2))
  })

  it('as preferências mostram só os seis tipos do estabelecimento', async () => {
    mockList([])
    const everyType = [
      'STATEMENT_PENDING_ATTACHMENT',
      'STATEMENT_SUBMITTED',
      'STATEMENT_APPROVED',
      'STATEMENT_REJECTED',
      'STATEMENT_PAID',
      'EXCEPTION_ADJUDICATED',
      'VOUCHER_CANCELLED',
      'STATEMENT_ATTACHMENT_REMOVED',
      'PAYABLE_PAID',
      'PASSWORD_RESET_BY_ADMIN',
      'SOMETHING_NEW',
    ]
    vi.mocked(getPreferences).mockResolvedValue({
      items: everyType.map((type) => pref({ type, channel: 'EMAIL' })),
    })
    renderPartner()
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Preferências' }))

    for (const label of PARTNER_TYPE_LABELS) {
      expect(await screen.findByRole('switch', { name: `${label} por e-mail` })).toBeInTheDocument()
    }
    for (const label of [...NOT_PARTNER_LABELS, 'SOMETHING_NEW']) {
      expect(screen.queryByRole('switch', { name: `${label} por e-mail` })).not.toBeInTheDocument()
    }
  })
})
