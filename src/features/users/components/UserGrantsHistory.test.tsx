import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  paganaUser,
  renderWithLocation,
  renderWithProviders,
} from '../../../test/renderWithProviders'
import { httpError } from '../../../lib/errors/factory'
import type { PageResult } from '../../../types/pagination.types'
import type { PermissionGrant, User } from '../types/user.types'
import { getUser } from '../api/users-api'
import { listUserGrants } from '../api/user-access-api'
import { UserGrantsHistory } from './UserGrantsHistory'
import { GRANTS_PAGE_SIZE, dayStartIso, grantStatusOf } from '../user-grants'

vi.mock('../api/user-access-api', () => ({
  listUserGrants: vi.fn(),
}))

vi.mock('../api/users-api', () => ({ getUser: vi.fn() }))

vi.mock('../../auth/api/permissions-api', () => ({
  listPermissions: vi.fn(() => Promise.resolve([])),
}))

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

const NAMES: Record<string, string> = {
  'admin-1': 'Ana Admin',
  'super-1': 'Sérgio Super',
}

function page(items: PermissionGrant[], total = items.length, offset = 0) {
  return { items, total, limit: GRANTS_PAGE_SIZE, offset } satisfies PageResult<PermissionGrant>
}

function grant(overrides: Partial<PermissionGrant> = {}): PermissionGrant {
  return {
    id: 'g-1',
    permission: 'canManageUsers',
    expiresAt: null,
    grantedVia: null,
    grantedBy: 'admin-1',
    createdAt: '2026-08-10T15:00:00Z',
    status: 'ACTIVE',
    revokedAt: null,
    revokedBy: null,
    ...overrides,
  }
}

function render() {
  return renderWithProviders(<UserGrantsHistory userId="user-1" />, {
    user: paganaUser({ permissions: ['canManageUsers'] }),
  })
}

function lastParams() {
  return vi.mocked(listUserGrants).mock.calls.at(-1)?.[1]
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(listUserGrants)
    .mockReset()
    .mockResolvedValue(page([grant()]))
  vi.mocked(getUser)
    .mockReset()
    .mockImplementation(async (id) => {
      const name = NAMES[id]
      if (!name) throw httpError('user.get', 404, { technicalMessage: 'not found' })
      return { id, name, email: null, login: id } as unknown as User
    })
})

describe('UserGrantsHistory — lista paginada (PP-385)', () => {
  it('abre em "Ativas": pede status=ACTIVE, primeira página, sem período', async () => {
    render()
    await screen.findByText('Gerenciar usuários')
    expect(listUserGrants).toHaveBeenCalledWith('user-1', {
      status: 'ACTIVE',
      limit: GRANTS_PAGE_SIZE,
      offset: 0,
    })
    expect(screen.getByLabelText('Situação das concessões')).toHaveValue('ACTIVE')
  })

  it('PP-473: sem canal no catálogo nem na concessão, não inventa "Aplicativo e portal web"', async () => {
    renderWithProviders(<UserGrantsHistory userId="user-1" />, {
      user: paganaUser({ permissions: ['canManageUsers'] }),
      permissionsCatalog: [],
    })
    expect(await screen.findByText('Gerenciar usuários')).toBeInTheDocument()
    expect(screen.queryByText('Aplicativo e portal web')).toBeNull()
  })

  it('mostra a primeira concessão e quem concedeu por último, separados (o autor pelo nome)', async () => {
    render()
    // `createdAt` é a PRIMEIRA concessão; `grantedBy`, a ÚLTIMA: dois chips.
    expect(await screen.findByText('Concedida pela primeira vez em 10/08/2026')).toBeInTheDocument()
    expect(await screen.findByText('Última concessão por Ana Admin')).toBeInTheDocument()
    expect(screen.queryByText(/Concedida em .* por/)).toBeNull()
    expect(screen.getByText('Ativa')).toBeInTheDocument()
    expect(screen.getByText('Sem prazo de expiração')).toBeInTheDocument()
  })

  it('PP-362: a origem aparece em texto; o id do pedido e o grantedVia cru nunca', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(
      page([
        grant({
          id: 'g-req',
          grantedVia: 'request:9f1c0000-aaaa',
          origin: { kind: 'request', requestId: '9f1c0000-aaaa' },
        }),
        grant({ id: 'g-man', grantedVia: 'manual', origin: { kind: 'manual' } }),
        grant({ id: 'g-old', grantedVia: 'GAV_CENTRAL', origin: { kind: 'legacy' } }),
      ]),
    )
    render()
    expect(await screen.findByText('Por pedido aprovado')).toBeInTheDocument()
    expect(screen.getByText('Concessão manual')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/9f1c0000|request:|GAV_CENTRAL|Perfil:/)
  })

  it('o subtítulo descreve o estado atual por permissão, não promete o histórico completo', async () => {
    render()
    await screen.findByText('Gerenciar usuários')
    expect(
      screen.getByText(/A situação atual de cada permissão já concedida a este usuário/),
    ).toHaveTextContent('o histórico completo de eventos fica na trilha de auditoria')
  })

  it('pagina no servidor: "Próxima página" pede o offset seguinte', async () => {
    vi.mocked(listUserGrants).mockImplementation(async (_id, params) =>
      page([grant({ id: `g-${params?.offset}` })], 45, params?.offset ?? 0),
    )
    render()
    await screen.findByRole('button', { name: 'Próxima página' })
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ offset: GRANTS_PAGE_SIZE }))
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ offset: 2 * GRANTS_PAGE_SIZE }))
    expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled()
  })

  it('com uma página só, a paginação aparece sem avanço possível (PP-297: o tamanho segue escolhível)', async () => {
    render()
    await screen.findByText('Gerenciar usuários')
    expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled()
  })

  it('erro de leitura: mensagem segura e "Tentar de novo"', async () => {
    vi.mocked(listUserGrants).mockRejectedValue(
      httpError('user.listGrants', 500, { technicalMessage: 'boom stack trace' }),
    )
    render()
    const alert = await screen.findByRole('alert')
    expect(alert).not.toHaveTextContent('boom')
    vi.mocked(listUserGrants).mockResolvedValue(page([grant()]))
    fireEvent.click(within(alert).getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Gerenciar usuários')).toBeInTheDocument()
  })
})

function renderAt(entry = '/usuarios/user-1') {
  return renderWithLocation(<UserGrantsHistory userId="user-1" />, {
    user: paganaUser({ permissions: ['canManageUsers'] }),
    initialEntries: [entry],
  })
}

describe('UserGrantsHistory — página e filtros na URL (PP-297)', () => {
  it('ir à página 2 grava page=2 na URL e consulta o offset seguinte', async () => {
    vi.mocked(listUserGrants).mockImplementation(async (_id, params) =>
      page([grant()], 45, params?.offset ?? 0),
    )
    const { location } = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Próxima página' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ offset: GRANTS_PAGE_SIZE }))
    expect(new URLSearchParams(location().search).get('page')).toBe('2')
  })

  it('"Todas" fica na URL como status=ALL e a consulta não leva status; Ativas (padrão) sai da URL', async () => {
    const { location } = renderAt()
    await screen.findByText('Gerenciar usuários')
    expect(new URLSearchParams(location().search).get('status')).toBeNull()
    fireEvent.change(screen.getByLabelText('Situação das concessões'), { target: { value: 'ALL' } })
    await waitFor(() => expect(lastParams()).toEqual({ limit: 20, offset: 0 }))
    expect(new URLSearchParams(location().search).get('status')).toBe('ALL')
    fireEvent.change(screen.getByLabelText('Situação das concessões'), {
      target: { value: 'ACTIVE' },
    })
    await waitFor(() => expect(lastParams()).toEqual({ status: 'ACTIVE', limit: 20, offset: 0 }))
    expect(new URLSearchParams(location().search).get('status')).toBeNull()
  })

  it('o período grava createdFrom/createdTo na URL', async () => {
    const { location } = renderAt()
    await screen.findByText('Gerenciar usuários')
    fireEvent.change(screen.getByLabelText('Primeira concessão a partir de'), {
      target: { value: '2026-08-01' },
    })
    fireEvent.change(screen.getByLabelText('Primeira concessão até'), {
      target: { value: '2026-08-31' },
    })
    await waitFor(() => {
      const params = new URLSearchParams(location().search)
      expect(params.get('createdFrom')).toBe('2026-08-01')
      expect(params.get('createdTo')).toBe('2026-08-31')
    })
  })

  it('URL com status inválido e page=0: cai em Ativas e na primeira página', async () => {
    renderAt('/usuarios/user-1?status=XYZ&page=0')
    await screen.findByText('Gerenciar usuários')
    expect(listUserGrants).toHaveBeenCalledWith('user-1', {
      status: 'ACTIVE',
      limit: GRANTS_PAGE_SIZE,
      offset: 0,
    })
    expect(screen.getByLabelText('Situação das concessões')).toHaveValue('ACTIVE')
  })

  it('voltar para a aba (desmontar e montar na mesma rota, URL limpa) restaura página e filtros', async () => {
    vi.mocked(listUserGrants).mockImplementation(async (_id, params) =>
      page([grant()], 45, params?.offset ?? 0),
    )
    const first = renderAt('/usuarios/user-1/historico')
    fireEvent.change(await screen.findByLabelText('Situação das concessões'), {
      target: { value: 'EXPIRED' },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Próxima página' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ status: 'EXPIRED', offset: 20 }))
    first.unmount()

    renderAt('/usuarios/user-1/historico')
    await waitFor(() =>
      expect(lastParams()).toEqual({ status: 'EXPIRED', limit: 20, offset: GRANTS_PAGE_SIZE }),
    )
    expect(screen.getByLabelText('Situação das concessões')).toHaveValue('EXPIRED')
  })
})

describe('UserGrantsHistory — página além da última e URL × storage (PP-297)', () => {
  it('page=5 com 45 itens (3 páginas): recua para a última página com itens e grava page=3', async () => {
    vi.mocked(listUserGrants).mockImplementation(async (_id, params) => {
      const offset = params?.offset ?? 0
      return page(offset >= 45 ? [] : [grant()], 45, offset)
    })
    const { location } = renderAt('/usuarios/user-1?page=5')
    await waitFor(() => expect(lastParams()).toEqual({ status: 'ACTIVE', limit: 20, offset: 40 }))
    await waitFor(() => expect(new URLSearchParams(location().search).get('page')).toBe('3'))
    expect(await screen.findByText('Gerenciar usuários')).toBeInTheDocument()
  })

  it('a URL com parâmetros vence o que ficou guardado da última visita', async () => {
    const first = renderAt('/usuarios/user-1/historico?status=REVOKED')
    await waitFor(() => expect(lastParams()).toMatchObject({ status: 'REVOKED' }))
    first.unmount()

    renderAt('/usuarios/user-1/historico?status=EXPIRED')
    await waitFor(() => expect(lastParams()).toMatchObject({ status: 'EXPIRED' }))
    expect(screen.getByLabelText('Situação das concessões')).toHaveValue('EXPIRED')
  })
})

describe('UserGrantsHistory — tamanho da página (PP-297)', () => {
  const sizeControl = () => within(screen.getByText('Por página:').parentElement as HTMLElement)

  it('com poucas concessões o seletor de tamanho continua visível', async () => {
    render()
    await screen.findByText('Gerenciar usuários')
    expect(screen.getByText('Por página:')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled()
  })

  it('sem concessões (total 0) não mostra o controle', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(page([]))
    render()
    await screen.findByText(/Nenhuma concessão ativa/)
    expect(screen.queryByText('Por página:')).not.toBeInTheDocument()
  })

  it('escolher 10 por página consulta limit 10 offset 0, mesmo estando na página 2', async () => {
    vi.mocked(listUserGrants).mockImplementation(async (_id, params) =>
      page([grant()], 45, params?.offset ?? 0),
    )
    const { location } = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Próxima página' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ offset: GRANTS_PAGE_SIZE }))

    const user = userEvent.setup()
    await user.click(sizeControl().getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: '10' }))
    await waitFor(() => expect(lastParams()).toEqual({ status: 'ACTIVE', limit: 10, offset: 0 }))
    const params = new URLSearchParams(location().search)
    expect(params.get('limit')).toBe('10')
    expect(params.get('page')).toBeNull()
  })

  it('limit fora dos tamanhos oferecidos na URL (limit=7) cai no padrão de 20', async () => {
    renderAt('/usuarios/user-1?limit=7')
    await screen.findByText('Gerenciar usuários')
    expect(listUserGrants).toHaveBeenCalledWith('user-1', {
      status: 'ACTIVE',
      limit: GRANTS_PAGE_SIZE,
      offset: 0,
    })
  })

  it('a última página recalcula com o novo tamanho: 45 itens em 50 por página são 1 página', async () => {
    vi.mocked(listUserGrants).mockImplementation(async (_id, params) =>
      page([grant()], 45, params?.offset ?? 0),
    )
    renderAt('/usuarios/user-1?page=3')
    await waitFor(() => expect(lastParams()).toMatchObject({ offset: 2 * GRANTS_PAGE_SIZE }))
    await screen.findByText('Por página:')
    const user = userEvent.setup()
    await user.click(sizeControl().getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: '50' }))
    await waitFor(() => expect(lastParams()).toEqual({ status: 'ACTIVE', limit: 50, offset: 0 }))
    expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled()
  })
})

describe('UserGrantsHistory — carregamento (PP-297)', () => {
  it('primeira carga: mostra "Carregando histórico…" e nem a lista nem o vazio', async () => {
    vi.mocked(listUserGrants).mockReturnValue(new Promise(() => {}))
    render()
    expect(await screen.findByRole('status')).toHaveTextContent('Carregando histórico')
    expect(screen.queryByText(/Nenhuma concessão/)).not.toBeInTheDocument()
    expect(screen.queryByText('Gerenciar usuários')).not.toBeInTheDocument()
  })

  it('o carregamento some quando a lista chega', async () => {
    render()
    expect(await screen.findByText('Gerenciar usuários')).toBeInTheDocument()
    expect(screen.queryByText(/Carregando histórico/)).not.toBeInTheDocument()
  })

  it('o carregamento some quando a leitura falha: aparece o alerta, não o carregando', async () => {
    vi.mocked(listUserGrants).mockRejectedValue(
      httpError('user.listGrants', 500, { technicalMessage: 'boom' }),
    )
    render()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText(/Carregando histórico/)).not.toBeInTheDocument()
  })

  it('troca de página mantém a lista anterior em vez de voltar ao carregando', async () => {
    vi.mocked(listUserGrants).mockImplementation(async (_id, params) => {
      if ((params?.offset ?? 0) > 0) return new Promise<PageResult<PermissionGrant>>(() => {})
      return page([grant()], 45, 0)
    })
    render()
    fireEvent.click(await screen.findByRole('button', { name: 'Próxima página' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ offset: GRANTS_PAGE_SIZE }))
    expect(screen.getByText('Gerenciar usuários')).toBeInTheDocument()
    expect(screen.queryByText(/Carregando histórico/)).not.toBeInTheDocument()
  })
})

describe('UserGrantsHistory — filtros (PP-288)', () => {
  it('situação: Revogadas, Vencidas e Todas (sem status) voltam à primeira página', async () => {
    vi.mocked(listUserGrants).mockImplementation(async (_id, params) =>
      page([grant()], 45, params?.offset ?? 0),
    )
    render()
    await screen.findByText('Gerenciar usuários')
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ offset: GRANTS_PAGE_SIZE }))

    const select = screen.getByLabelText('Situação das concessões')
    fireEvent.change(select, { target: { value: 'REVOKED' } })
    await waitFor(() => expect(lastParams()).toEqual({ status: 'REVOKED', limit: 20, offset: 0 }))
    fireEvent.change(select, { target: { value: 'EXPIRED' } })
    await waitFor(() => expect(lastParams()).toEqual({ status: 'EXPIRED', limit: 20, offset: 0 }))
    fireEvent.change(select, { target: { value: 'ALL' } })
    await waitFor(() => expect(lastParams()).toEqual({ limit: 20, offset: 0 }))
  })

  it('período: "de" é o início do dia (inclusivo) e "até" inclui o dia inteiro (createdTo exclusivo)', async () => {
    render()
    await screen.findByText('Gerenciar usuários')
    fireEvent.change(screen.getByLabelText('Primeira concessão a partir de'), {
      target: { value: '2026-08-01' },
    })
    fireEvent.change(screen.getByLabelText('Primeira concessão até'), {
      target: { value: '2026-08-31' },
    })
    await waitFor(() =>
      expect(lastParams()).toEqual({
        status: 'ACTIVE',
        createdFrom: new Date(2026, 7, 1).toISOString(),
        createdTo: new Date(2026, 8, 1).toISOString(),
        limit: 20,
        offset: 0,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Limpar período' }))
    await waitFor(() => expect(lastParams()).toEqual({ status: 'ACTIVE', limit: 20, offset: 0 }))
  })

  it('período invertido: avisa e não consulta', async () => {
    render()
    await screen.findByText('Gerenciar usuários')
    fireEvent.change(screen.getByLabelText('Primeira concessão a partir de'), {
      target: { value: '2026-09-10' },
    })
    await waitFor(() => expect(lastParams()).toMatchObject({ createdFrom: expect.any(String) }))
    const calls = vi.mocked(listUserGrants).mock.calls.length
    fireEvent.change(screen.getByLabelText('Primeira concessão até'), {
      target: { value: '2026-09-01' },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A data inicial do período é depois da data final.',
    )
    expect(listUserGrants).toHaveBeenCalledTimes(calls)
    expect(screen.queryByText('Gerenciar usuários')).not.toBeInTheDocument()
  })

  it('vazio por filtro: texto da situação escolhida', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(page([]))
    render()
    expect(
      await screen.findByText(/Nenhuma concessão ativa\. Aplique um perfil/),
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Situação das concessões'), {
      target: { value: 'REVOKED' },
    })
    expect(await screen.findByText('Nenhuma concessão revogada.')).toBeInTheDocument()
  })
})

describe('UserGrantsHistory — situação das concessões', () => {
  it('revogada: selo "Revogada" com a data e o nome de quem revogou, sem ação', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(
      page([
        grant({
          status: 'REVOKED',
          revokedAt: '2026-09-20T13:00:00Z',
          revokedBy: 'super-1',
        }),
      ]),
    )
    render()
    expect(await screen.findByText('Revogada')).toBeInTheDocument()
    expect(await screen.findByText('Revogada em 20/09/2026 por Sérgio Super')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Revogar/ })).not.toBeInTheDocument()
  })

  it('revogada por autor fora do alcance: mostra a data e omite o "por", nunca o UUID', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(
      page([
        grant({
          status: 'REVOKED',
          revokedAt: '2026-09-20T13:00:00Z',
          revokedBy: '6f1c2a8e-0000-4000-8000-000000000000',
        }),
      ]),
    )
    render()
    expect(await screen.findByText('Revogada em 20/09/2026')).toBeInTheDocument()
    expect(screen.queryByText(/6f1c2a8e/)).not.toBeInTheDocument()
  })

  it('vencida: selo "Vencida" com a data, sem ação', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(
      page([grant({ status: 'EXPIRED', expiresAt: '2026-01-15T12:00:00Z' })]),
    )
    render()
    expect(await screen.findByText('Vencida')).toBeInTheDocument()
    expect(screen.getByText('Venceu em 15/01/2026')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Revogar/ })).not.toBeInTheDocument()
  })

  it('só histórico: nenhuma ação de revogar, nem na ativa (revogar mora nas adicionais)', async () => {
    render()
    await screen.findByText('Gerenciar usuários')
    expect(screen.queryByRole('button', { name: /Revogar/ })).not.toBeInTheDocument()
  })

  it('API sem `status` (anterior ao PP-288): deriva como o servidor', () => {
    const now = new Date('2026-10-01T00:00:00Z')
    expect(grantStatusOf(grant({ status: undefined }), now)).toBe('ACTIVE')
    expect(
      grantStatusOf(grant({ status: undefined, expiresAt: '2026-10-01T00:00:00Z' }), now),
    ).toBe('EXPIRED')
    expect(
      grantStatusOf(
        grant({ status: undefined, expiresAt: '2020-01-01T00:00:00Z', revokedAt: '2026-01-01' }),
        now,
      ),
    ).toBe('REVOKED')
  })

  it('dayStartIso: início do dia local; inválido não vira filtro', () => {
    expect(dayStartIso('2026-02-28', 1)).toBe(new Date(2026, 2, 1).toISOString())
    expect(dayStartIso('')).toBeUndefined()
    expect(dayStartIso('28/02/2026')).toBeUndefined()
  })
})
