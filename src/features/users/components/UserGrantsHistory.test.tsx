import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { notify } from '../../../components/@core/CustomToast'
import { httpError } from '../../../lib/errors/factory'
import type { PageResult } from '../../../types/pagination.types'
import type { PermissionGrant, User } from '../types/user.types'
import { getUser } from '../api/users-api'
import { listUserGrants, revokeUserPermission } from '../api/user-access-api'
import { UserGrantsHistory } from './UserGrantsHistory'
import { GRANTS_PAGE_SIZE, dayStartIso, grantStatusOf } from '../user-grants'

vi.mock('../api/user-access-api', () => ({
  listUserGrants: vi.fn(),
  revokeUserPermission: vi.fn(() => Promise.resolve()),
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

function render(canRevoke = true) {
  return renderWithProviders(
    <UserGrantsHistory userId="user-1" userName="Fulano" canRevoke={canRevoke} />,
    { user: paganaUser({ permissions: ['canManageUsers'] }) },
  )
}

function lastParams() {
  return vi.mocked(listUserGrants).mock.calls.at(-1)?.[1]
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(listUserGrants)
    .mockReset()
    .mockResolvedValue(page([grant()]))
  vi.mocked(revokeUserPermission).mockReset().mockResolvedValue(undefined)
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

  it('sem mais de uma página, não mostra a paginação', async () => {
    render()
    await screen.findByText('Gerenciar usuários')
    expect(screen.queryByRole('button', { name: 'Próxima página' })).not.toBeInTheDocument()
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
    fireEvent.change(select, { target: { value: '' } })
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

  it('sem permissão para revogar: nenhuma ação, nem na ativa', async () => {
    render(false)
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

describe('UserGrantsHistory — revogar com confirmação (PP-384/PP-385)', () => {
  async function openConfirmation() {
    render()
    fireEvent.click(await screen.findByRole('button', { name: 'Revogar Gerenciar usuários' }))
    return screen.findByRole('dialog', { name: 'Revogar permissão' })
  }

  it('o botão é "Revogar" e abre a confirmação com o aviso de sessões e de histórico', async () => {
    const dialog = await openConfirmation()
    expect(dialog).toHaveTextContent('Revogar Gerenciar usuários de Fulano?')
    expect(dialog).toHaveTextContent('O usuário será desconectado de todas as sessões')
    expect(dialog).toHaveTextContent(
      'A concessão fica registrada como revogada até ser concedida de novo.',
    )
    expect(revokeUserPermission).not.toHaveBeenCalled()
  })

  it('cancelar não revoga', async () => {
    const dialog = await openConfirmation()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(revokeUserPermission).not.toHaveBeenCalled()
  })

  it('confirmar revoga, avisa e relê a lista', async () => {
    const dialog = await openConfirmation()
    const callsBefore = vi.mocked(listUserGrants).mock.calls.length
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revogar' }))
    await waitFor(() =>
      expect(revokeUserPermission).toHaveBeenCalledWith('user-1', 'canManageUsers'),
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Permissão revogada',
        'A concessão fica registrada como revogada até ser concedida de novo, e as sessões do usuário foram encerradas.',
      ),
    )
    await waitFor(() =>
      expect(vi.mocked(listUserGrants).mock.calls.length).toBeGreaterThan(callsBefore),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('404 (já revogada por outra pessoa): aviso brando e relê a lista, sem toast de erro', async () => {
    vi.mocked(revokeUserPermission).mockRejectedValue(
      httpError('user.revokeGrant', 404, { technicalMessage: 'Grant not found' }),
    )
    const dialog = await openConfirmation()
    const callsBefore = vi.mocked(listUserGrants).mock.calls.length
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revogar' }))
    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith(
        'Concessão já revogada',
        'Esta concessão já tinha sido revogada. A lista foi atualizada.',
      ),
    )
    await waitFor(() =>
      expect(vi.mocked(listUserGrants).mock.calls.length).toBeGreaterThan(callsBefore),
    )
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('409 PERMISSION_REQUIRED_BY_GRANTED: explica o pré-requisito', async () => {
    vi.mocked(revokeUserPermission).mockRejectedValue(
      httpError('user.revokeGrant', 409, {
        technicalMessage: 'required',
        code: 'PERMISSION_REQUIRED_BY_GRANTED',
      }),
    )
    const dialog = await openConfirmation()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revogar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível revogar a permissão',
        'Esta permissão é pré-requisito de outra concessão ativa. Revogue aquela primeiro.',
      ),
    )
  })
})
