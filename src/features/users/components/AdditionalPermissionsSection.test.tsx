import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { notify } from '../../../components/@core/CustomToast'
import { httpError } from '../../../lib/errors/factory'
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

function listOf(items: PermissionGrant[]) {
  return { items, total: items.length, limit: 200, offset: 0 }
}

function renderSection(
  props: Partial<React.ComponentProps<typeof AdditionalPermissionsSection>> = {},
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
    { user: paganaUser({ permissions: ['canManageUsers'] }) },
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(listUserGrants)
    .mockReset()
    .mockResolvedValue(listOf([grant()]))
  vi.mocked(revokeUserPermission).mockReset().mockResolvedValue(undefined)
})

describe('AdditionalPermissionsSection — lista', () => {
  it('lista a permissão com rótulo, "sem prazo" e a origem manual (quem e quando)', async () => {
    renderSection()
    const row = await screen.findByTestId('additional-row')
    expect(within(row).getByText('Ver trilha de auditoria')).toBeInTheDocument()
    expect(within(row).getByText('Sem prazo')).toBeInTheDocument()
    expect(within(row).getByText('Concedida por Ana Admin em 10/08/2026')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Permissões adicionais' })).toBeInTheDocument()
  })

  it('mostra "válida até" para a que tem prazo e "vencida" em cinza (sem Revogar)', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(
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
    expect(within(rows[1]).queryByRole('button', { name: /Revogar/ })).toBeNull()
  })

  it('origem por pedido não mostra o id do pedido; legado não mostra origem alguma', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(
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
    expect(rows[1]).not.toHaveTextContent(/Concedida|Pedido|GAV_CENTRAL|manual/)
  })

  it('sem nome de quem concedeu, a origem manual mostra só a data, nunca o id', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(listOf([grant({ grantedByName: null })]))
    renderSection()
    const row = await screen.findByTestId('additional-row')
    expect(within(row).getByText('Concedida em 10/08/2026')).toBeInTheDocument()
    expect(row).not.toHaveTextContent('admin-1')
  })

  it('marca "coberta pelo perfil"', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(listOf([grant({ coveredByProfile: true })]))
    renderSection()
    const row = await screen.findByTestId('additional-row')
    expect(within(row).getByText('Coberta pelo perfil')).toBeInTheDocument()
  })

  it('não lista as revogadas (ficam no histórico)', async () => {
    vi.mocked(listUserGrants).mockResolvedValue(
      listOf([grant({ status: 'REVOKED', revokedAt: '2026-09-01T00:00:00Z' })]),
    )
    renderSection()
    expect(await screen.findByText('Nenhuma permissão adicional.')).toBeInTheDocument()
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
