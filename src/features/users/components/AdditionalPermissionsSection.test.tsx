import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { notify } from '../../../components/@core/CustomToast'
import { httpError } from '../../../lib/errors/factory'
import type { RemotePermissionDefinition } from '../../auth/permissions/permission-requirement'
import type { PermissionGrant } from '../types/user.types'
import { listUserGrants, revokeUserPermission } from '../api/user-access-api'
import { AdditionalPermissionsSection } from './AdditionalPermissionsSection'

vi.mock('../api/user-access-api', () => ({
  listUserGrants: vi.fn(),
  revokeUserPermission: vi.fn(() => Promise.resolve()),
  grantUserPermissions: vi.fn(() => Promise.resolve([])),
}))

vi.mock('../../auth/api/permissions-api', () => ({
  listPermissions: vi.fn(() => Promise.resolve([])),
}))

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

function grant(overrides: Partial<PermissionGrant> = {}): PermissionGrant {
  return {
    id: 'g-1',
    permission: 'canViewAudit',
    expiresAt: null,
    grantedVia: 'manual',
    grantedBy: 'admin-1',
    createdAt: '2026-08-10T15:00:00Z',
    status: 'ACTIVE',
    revokedAt: null,
    revokedBy: null,
    origin: { kind: 'manual' },
    grantedByName: 'Ana Admin',
    coveredByProfile: false,
    ...overrides,
  }
}

/** A API de verdade: filtra por `status` e pagina por `limit`/`offset`. */
function serverOf(all: PermissionGrant[]) {
  return async (_id: string, params: { status?: string; limit?: number; offset?: number } = {}) => {
    const matching = all.filter((item) => !params.status || item.status === params.status)
    const offset = params.offset ?? 0
    const limit = params.limit ?? 50
    return { items: matching.slice(offset, offset + limit), total: matching.length, limit, offset }
  }
}

function listOf(items: PermissionGrant[]) {
  return serverOf(items)
}

function renderSection(
  props: Partial<React.ComponentProps<typeof AdditionalPermissionsSection>> = {},
  permissionsCatalog?: RemotePermissionDefinition[],
) {
  return renderWithProviders(
    <AdditionalPermissionsSection
      userId="user-1"
      userName="Fulano"
      profileFlags={['canManageUsers']}
      canRevoke
      isPagana
      {...props}
    />,
    { user: paganaUser({ permissions: ['canManageUsers'] }), permissionsCatalog },
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(listUserGrants)
    .mockReset()
    .mockImplementation(listOf([grant()]))
  vi.mocked(revokeUserPermission).mockReset().mockResolvedValue(undefined)
})

describe('AdditionalPermissionsSection — lista', () => {
  it('lista a permissão com rótulo, "sem prazo" e a origem manual (quem e quando)', async () => {
    renderSection()
    const row = await screen.findByTestId('additional-row')
    expect(within(row).getByText('Ver trilha de auditoria')).toBeInTheDocument()
    expect(within(row).getByText('Sem prazo')).toBeInTheDocument()
    expect(within(row).getByText('Concedida por Ana Admin')).toBeInTheDocument()
    expect(within(row).getByText('Primeira concessão em 10/08/2026')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Permissões adicionais' })).toBeInTheDocument()
  })

  it('PP-370: mostra o canal da permissão (o da concessão; sem ele e sem catálogo, nenhum)', async () => {
    vi.mocked(listUserGrants).mockImplementation(
      listOf([
        grant({ id: 'g-web', permission: 'canViewAudit' }),
        grant({ id: 'g-app', permission: 'canAttachFilesToGav', channel: 'app' }),
        grant({ id: 'g-both', permission: 'canReadQrCodeAndCode', channel: undefined }),
      ]),
    )
    // Catálogo vazio: o canal vem da concessão; sem ele, não há chip (PP-473:
    // o canal mora só na API, não há mais cópia local).
    renderSection({}, [])
    const rows = await screen.findAllByTestId('additional-row')
    const rowOf = (label: string) => rows.find((row) => within(row).queryByText(label))!
    expect(within(rowOf('Ver trilha de auditoria')).queryByText('Portal web')).toBeNull()
    expect(within(rowOf('Anexar arquivos para GAV')).getByText('Aplicativo')).toBeInTheDocument()
    expect(within(rowOf('Ler QR Code e código')).queryByText('Aplicativo e portal web')).toBeNull()
  })

  it('mostra "válida até" para a que tem prazo e "vencida" em cinza (revogável para limpar)', async () => {
    vi.mocked(listUserGrants).mockImplementation(
      listOf([
        grant({ id: 'a', expiresAt: '2030-01-15T12:00:00Z' }),
        grant({
          id: 'b',
          permission: 'canIssueVouchers',
          expiresAt: '2026-01-02T12:00:00Z',
          status: 'EXPIRED',
        }),
      ]),
    )
    renderSection()
    const rows = await screen.findAllByTestId('additional-row')
    expect(within(rows[0]).getByText('Válida até 15/01/2030')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Vencida em 02/01/2026')).toBeInTheDocument()
    expect(rows[1]).toHaveAttribute('data-status', 'EXPIRED')
    expect(within(rows[1]).getByRole('button', { name: /Revogar/ })).toBeInTheDocument()
  })

  it('origem por pedido não mostra o id do pedido; legado não mostra origem alguma', async () => {
    vi.mocked(listUserGrants).mockImplementation(
      listOf([
        grant({
          id: 'a',
          grantedVia: 'request:9f1c0000-aaaa',
          origin: { kind: 'request', requestId: '9f1c0000-aaaa' },
        }),
        grant({
          id: 'b',
          permission: 'canIssueVouchers',
          grantedVia: 'GAV_CENTRAL',
          origin: { kind: 'legacy' },
          grantedByName: null,
        }),
      ]),
    )
    renderSection()
    const rows = await screen.findAllByTestId('additional-row')
    expect(within(rows[0]).getByText(/Pedido de concessão aprovado/)).toBeInTheDocument()
    expect(rows[0]).not.toHaveTextContent('9f1c0000')
    expect(rows[1]).not.toHaveTextContent(/Concedida por|Pedido|GAV_CENTRAL|manual/)
  })

  it('sem nome de quem concedeu, não inventa autor e nunca mostra o id', async () => {
    vi.mocked(listUserGrants).mockImplementation(listOf([grant({ grantedByName: null })]))
    renderSection()
    const row = await screen.findByTestId('additional-row')
    expect(within(row).getByText('Concedida manualmente')).toBeInTheDocument()
    expect(within(row).getByText('Primeira concessão em 10/08/2026')).toBeInTheDocument()
    expect(row).not.toHaveTextContent('admin-1')
  })

  it('marca "coberta pelo perfil"', async () => {
    vi.mocked(listUserGrants).mockImplementation(listOf([grant({ coveredByProfile: true })]))
    renderSection()
    const row = await screen.findByTestId('additional-row')
    expect(within(row).getByText('Coberta pelo perfil')).toBeInTheDocument()
    // Explicação visível (não só tooltip): revogar limpa a lista.
    expect(
      within(row).getByText(/perfil atual já dá esta permissão.*pode ser revogada/),
    ).toBeVisible()
    expect(row.querySelector('[title]')).toBeNull()
  })

  it('coberta sem poder revogar: explica que é redundante, sem prometer revogação', async () => {
    vi.mocked(listUserGrants).mockImplementation(listOf([grant({ coveredByProfile: true })]))
    renderSection({ canRevoke: false })
    const row = await screen.findByTestId('additional-row')
    expect(within(row).getByText(/concessão é redundante/)).toBeInTheDocument()
    expect(row).not.toHaveTextContent('pode ser revogada')
  })

  it('PP-370: mais de 200 linhas com muitas revogadas ainda mostra TODAS as vigentes', async () => {
    const revoked = Array.from({ length: 450 }, (_, index) =>
      grant({
        id: `r-${index}`,
        status: 'REVOKED',
        revokedAt: '2026-09-01T00:00:00Z',
        createdAt: '2026-09-02T00:00:00Z',
      }),
    )
    const live = Array.from({ length: 205 }, (_, index) => grant({ id: `a-${index}` }))
    vi.mocked(listUserGrants).mockImplementation(serverOf([...revoked, ...live]))
    renderSection()
    await waitFor(() => expect(screen.getAllByTestId('additional-row')).toHaveLength(205))
    // Nunca pediu revogadas, e paginou as vigentes (200 + 5).
    const calls = vi.mocked(listUserGrants).mock.calls.map(([, params]) => params)
    expect(calls.every((params) => params?.status !== 'REVOKED' && params?.status)).toBe(true)
    expect(calls.filter((params) => params?.status === 'ACTIVE')).toHaveLength(2)
  })

  it('não lista as revogadas (ficam no histórico)', async () => {
    vi.mocked(listUserGrants).mockImplementation(
      listOf([grant({ status: 'REVOKED', revokedAt: '2026-09-01T00:00:00Z' })]),
    )
    renderSection()
    expect(await screen.findByText('Nenhuma permissão adicional.')).toBeInTheDocument()
    expect(listUserGrants).not.toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ status: 'REVOKED' }),
    )
    expect(screen.queryByTestId('additional-row')).toBeNull()
  })

  it('lê vigentes e vencidas em paralelo (uma não espera a outra)', async () => {
    vi.mocked(listUserGrants).mockImplementation((_id, params) =>
      params?.status === 'ACTIVE'
        ? new Promise(() => {})
        : serverOf([grant({ status: 'EXPIRED' })])(_id, params),
    )
    renderSection()
    await waitFor(() =>
      expect(listUserGrants).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ status: 'EXPIRED' }),
      ),
    )
  })

  it('falha parcial (vencidas) mostra o erro, nunca a lista pela metade', async () => {
    const server = serverOf([grant()])
    vi.mocked(listUserGrants).mockImplementation((id, params) =>
      params?.status === 'EXPIRED'
        ? Promise.reject(httpError('user.listGrants', 500, { technicalMessage: 'boom' }))
        : server(id, params),
    )
    renderSection()
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
    expect(screen.queryByTestId('additional-row')).toBeNull()
  })

  it('erro de leitura: mensagem segura e nova tentativa', async () => {
    vi.mocked(listUserGrants).mockRejectedValue(
      httpError('user.listGrants', 500, { technicalMessage: 'boom stack' }),
    )
    renderSection()
    const alert = await screen.findByRole('alert')
    expect(alert).not.toHaveTextContent('boom')
    expect(within(alert).getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})

describe('AdditionalPermissionsSection — revogar (só pagana)', () => {
  it('sem canRevoke não há botão Revogar', async () => {
    renderSection({ canRevoke: false })
    await screen.findByTestId('additional-row')
    expect(screen.queryByRole('button', { name: /Revogar/ })).toBeNull()
  })

  it('vencida também pode ser revogada, com texto de limpeza da lista', async () => {
    vi.mocked(listUserGrants).mockImplementation(
      listOf([grant({ expiresAt: '2026-01-02T12:00:00Z', status: 'EXPIRED' })]),
    )
    renderSection()
    fireEvent.click(await screen.findByRole('button', { name: 'Revogar Ver trilha de auditoria' }))
    const dialog = await screen.findByRole('dialog', { name: 'Revogar permissão adicional' })
    expect(within(dialog).getByText(/já venceu/)).toBeInTheDocument()
    expect(dialog).toHaveTextContent(/desconecta o usuário de todas as sessões/)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revogar' }))
    await waitFor(() =>
      expect(revokeUserPermission).toHaveBeenCalledWith('user-1', 'canViewAudit', undefined),
    )
  })

  it('confirma em Dialog e envia o motivo opcional', async () => {
    renderSection()
    fireEvent.click(await screen.findByRole('button', { name: 'Revogar Ver trilha de auditoria' }))
    const dialog = await screen.findByRole('dialog', { name: 'Revogar permissão adicional' })
    expect(revokeUserPermission).not.toHaveBeenCalled()
    fireEvent.change(within(dialog).getByLabelText('Motivo (opcional)'), {
      target: { value: 'Mudou de área' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revogar' }))
    await waitFor(() =>
      expect(revokeUserPermission).toHaveBeenCalledWith('user-1', 'canViewAudit', 'Mudou de área'),
    )
  })

  it('o motivo é limitado a 200 caracteres', async () => {
    renderSection()
    fireEvent.click(await screen.findByRole('button', { name: 'Revogar Ver trilha de auditoria' }))
    const dialog = await screen.findByRole('dialog', { name: 'Revogar permissão adicional' })
    expect(within(dialog).getByLabelText('Motivo (opcional)')).toHaveAttribute('maxlength', '200')
  })

  it('409 PERMISSION_REQUIRED_BY_GRANTED nomeia as dependentes', async () => {
    vi.mocked(revokeUserPermission).mockRejectedValue(
      httpError('user.revokeGrant', 409, {
        technicalMessage: 'required',
        code: 'PERMISSION_REQUIRED_BY_GRANTED',
        responseBody: { code: 'PERMISSION_REQUIRED_BY_GRANTED', permissions: ['canIssueVouchers'] },
      }),
    )
    renderSection()
    fireEvent.click(await screen.findByRole('button', { name: 'Revogar Ver trilha de auditoria' }))
    const dialog = await screen.findByRole('dialog', { name: 'Revogar permissão adicional' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revogar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível revogar a permissão',
        expect.stringContaining('Emitir vouchers'),
      ),
    )
  })

  async function confirmRevoke() {
    fireEvent.click(await screen.findByRole('button', { name: 'Revogar Ver trilha de auditoria' }))
    const dialog = await screen.findByRole('dialog', { name: 'Revogar permissão adicional' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revogar' }))
  }

  it('sucesso numa vigente avisa que as sessões foram encerradas', async () => {
    renderSection()
    await confirmRevoke()
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Permissão revogada',
        expect.stringContaining('sessões do usuário foram encerradas'),
      ),
    )
  })

  it('sucesso numa vencida também avisa que as sessões foram encerradas (a API revoga as sessões)', async () => {
    vi.mocked(listUserGrants).mockImplementation(
      listOf([grant({ expiresAt: '2026-01-02T12:00:00Z', status: 'EXPIRED' })]),
    )
    renderSection()
    await confirmRevoke()
    await waitFor(() => expect(notify.success).toHaveBeenCalledTimes(1))
    const [, body] = vi.mocked(notify.success).mock.calls[0]
    expect(body).toMatch(/vencida saiu da lista/)
    expect(body).toMatch(/sessões do usuário foram encerradas/)
  })

  it('404 e a releitura confirma que ela saiu: "já revogada"', async () => {
    const server = serverOf([grant()])
    let revoked = false
    vi.mocked(listUserGrants).mockImplementation((id, params) =>
      revoked ? serverOf([])(id, params) : server(id, params),
    )
    vi.mocked(revokeUserPermission).mockImplementation(async () => {
      revoked = true
      throw httpError('user.revokeGrant', 404, { technicalMessage: 'holds no grant' })
    })
    renderSection()
    await confirmRevoke()
    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith('Concessão já revogada', expect.any(String)),
    )
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('404 com a permissão ainda na lista: erro genérico, não "já revogada"', async () => {
    vi.mocked(revokeUserPermission).mockRejectedValue(
      httpError('user.revokeGrant', 404, { technicalMessage: 'User x not found' }),
    )
    renderSection()
    await confirmRevoke()
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível revogar a permissão',
        expect.any(String),
      ),
    )
    expect(notify.info).not.toHaveBeenCalled()
    expect(vi.mocked(notify.error).mock.calls[0][1]).not.toContain('not found')
  })

  it('404 e a releitura também falha (conta fora do alcance): erro genérico', async () => {
    const server = serverOf([grant()])
    let gone = false
    vi.mocked(listUserGrants).mockImplementation((id, params) =>
      gone
        ? Promise.reject(httpError('user.listGrants', 404, { technicalMessage: 'User x' }))
        : server(id, params),
    )
    vi.mocked(revokeUserPermission).mockImplementation(async () => {
      gone = true
      throw httpError('user.revokeGrant', 404, { technicalMessage: 'User x not found' })
    })
    renderSection()
    await confirmRevoke()
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível revogar a permissão',
        expect.any(String),
      ),
    )
    expect(notify.info).not.toHaveBeenCalled()
  })

  it('403 SUPERADMIN_REQUIRED vira a frase do superadmin', async () => {
    vi.mocked(revokeUserPermission).mockRejectedValue(
      httpError('user.revokeGrant', 403, { technicalMessage: 'x', code: 'SUPERADMIN_REQUIRED' }),
    )
    renderSection()
    fireEvent.click(await screen.findByRole('button', { name: 'Revogar Ver trilha de auditoria' }))
    const dialog = await screen.findByRole('dialog', { name: 'Revogar permissão adicional' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revogar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível revogar a permissão',
        'Esta ação exige um superadmin Pagana.',
      ),
    )
  })
})

describe('AdditionalPermissionsSection — sem adicionar', () => {
  it('canAdd falso (própria conta) esconde o formulário', async () => {
    renderSection({ canAdd: false })
    await screen.findByTestId('additional-row')
    expect(screen.queryByRole('button', { name: 'Adicionar permissões' })).toBeNull()
  })
})
