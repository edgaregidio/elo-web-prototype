import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../test/renderWithProviders'
import type { RemotePermissionDefinition } from '../auth/permissions/permission-requirement'
import { PERMISSION_FLAGS } from '../auth/permissions/permissions.catalog'
import { AddAdditionalPermissionForm } from '../users/components/AddAdditionalPermissionForm'
import { AdditionalPermissionsSection } from '../users/components/AdditionalPermissionsSection'
import type { PermissionGrant } from '../users/types/user.types'
import { listUserGrants } from '../users/api/user-access-api'
import { ProfilePicker } from './components/ProfilePicker'
import { PERMISSION_PRESENTATION } from './permission-presentation'
import type { PermissionProfile } from './types/profile.types'

vi.mock('../users/api/user-access-api', () => ({
  listUserGrants: vi.fn(),
  revokeUserPermission: vi.fn(() => Promise.resolve()),
  grantUserPermissions: vi.fn(() => Promise.resolve([])),
}))

vi.mock('../auth/api/permissions-api', () => ({
  listPermissions: vi.fn(() => Promise.resolve([])),
}))

// O catálogo da API diz `both` para o que a apresentação local diz `web`.
const catalog: RemotePermissionDefinition[] = PERMISSION_FLAGS.map((name) => ({
  name,
  scope: 'gav',
  channel: name === 'canIssueVouchers' ? 'both' : 'web',
  exposesMonetaryTotals: false,
  description: '',
}))

const profile: PermissionProfile = {
  id: 'g1',
  name: 'GAV_FIN',
  label: 'GAV Financeiro',
  description: '',
  kind: 'gav',
  immutable: false,
  permissions: ['canIssueVouchers'],
}

const issueGrant: PermissionGrant = {
  id: 'g-issue',
  permission: 'canIssueVouchers',
  expiresAt: null,
  grantedVia: 'manual',
  grantedBy: null,
  status: 'ACTIVE',
  origin: { kind: 'manual' },
  // Sem `channel` na concessão: cai no catálogo.
}

function serve(all: PermissionGrant[]) {
  vi.mocked(listUserGrants).mockImplementation(async (_id, params = {}) => {
    const items = all.filter((item) => item.status === params.status)
    return { items, total: items.length, limit: 200, offset: 0 }
  })
}

const BOTH = 'Aplicativo e portal web'
const WEB = 'Portal web'

describe('canal da permissão — uma só fonte (catálogo da API primeiro)', () => {
  it('a apresentação local diz web, o catálogo diz both', () => {
    expect(PERMISSION_PRESENTATION.canIssueVouchers.channel).toBe('web')
  })

  it('o seletor de perfil mostra o canal do catálogo', async () => {
    renderWithProviders(
      <ProfilePicker profiles={[profile]} kind="gav" value="g1" onChange={() => {}} isPagana />,
      { user: paganaUser(), permissionsCatalog: catalog },
    )
    const section = await screen.findByRole('region', { name: 'Permissões do perfil' })
    const row = within(section).getByText('Emitir vouchers').closest('li')!
    expect(within(row).getByText(BOTH)).toBeInTheDocument()
    expect(within(row).queryByText(WEB)).toBeNull()
  })

  it('a lista de adicionais mostra o canal do catálogo', async () => {
    serve([issueGrant])
    renderWithProviders(
      <AdditionalPermissionsSection
        userId="user-1"
        profileFlags={['canManageUsers']}
        canRevoke
        canAdd={false}
        isPagana
      />,
      { user: paganaUser(), permissionsCatalog: catalog },
    )
    const row = await screen.findByTestId('additional-row')
    await waitFor(() => expect(within(row).getByText(BOTH)).toBeInTheDocument())
    expect(within(row).queryByText(WEB)).toBeNull()
  })

  it('o formulário de adicionar mostra o canal do catálogo', async () => {
    renderWithProviders(
      <AddAdditionalPermissionForm userId="user-1" profileFlags={[]} activeGrants={[]} isPagana />,
      { user: paganaUser(), permissionsCatalog: catalog },
    )
    const checkbox = await screen.findByRole('checkbox', { name: /Emitir vouchers/ })
    const item = checkbox.parentElement as HTMLElement
    expect(within(item).getByText(BOTH)).toBeInTheDocument()
    expect(within(item).queryByText(WEB)).toBeNull()
  })

  it('o canal da concessão vale quando o catálogo não traz a permissão', async () => {
    serve([{ ...issueGrant, channel: 'app' }])
    renderWithProviders(
      <AdditionalPermissionsSection
        userId="user-1"
        profileFlags={[]}
        canRevoke
        canAdd={false}
        isPagana
      />,
      {
        user: paganaUser(),
        permissionsCatalog: catalog.filter((item) => item.name !== 'canIssueVouchers'),
      },
    )
    const row = await screen.findByTestId('additional-row')
    expect(within(row).getByText('Aplicativo')).toBeInTheDocument()
  })
})
