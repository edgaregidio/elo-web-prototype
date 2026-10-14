import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { UserGrantsPanel } from './UserGrantsPanel'
import * as usersApi from '../api/users-api'
import * as userAccessApi from '../api/user-access-api'
import type { PermissionGrant } from '../types/user.types'
import type { PageResult } from '../../../types/pagination.types'

vi.mock('../api/users-api')
vi.mock('../api/user-access-api')

function grantsPage(items: PermissionGrant[]): PageResult<PermissionGrant> {
  return { items, total: items.length, limit: 50, offset: 0 }
}

function renderPanel(overrides: Partial<Parameters<typeof UserGrantsPanel>[0]> = {}) {
  const queryClient = new QueryClient()
  return render(
    <QueryClientProvider client={queryClient}>
      <UserGrantsPanel
        userId="user-1"
        isEditingSelf={false}
        isPagana={false}
        variant="manage"
        applyProfile={{ mode: 'currentRole', roleId: 'role-admin' }}
        permissionOptions={[{ name: 'canIssueVouchers', label: 'Emitir vouchers' }]}
        // Sem default de verdade (o componente não tem um) — só para o TS
        // aceitar o spread de um `Partial`; todo teste abaixo passa o seu
        // próprio valor explicitamente em `overrides`, nunca depende deste.
        allowIndividualGrant={false}
        {...overrides}
      />
    </QueryClientProvider>,
  )
}

describe('UserGrantsPanel', () => {
  it('modo manage, applyProfile currentRole: mostra o botão único, sem seletor de perfil', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(grantsPage([]))
    renderPanel({ allowIndividualGrant: true })
    expect(
      await screen.findByRole('button', { name: /aplicar concessões do perfil salvo/i }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: /perfil/i })).not.toBeInTheDocument()
  })

  it('clicar em "Aplicar concessões do perfil salvo" chama grantUserProfile com o roleId atual', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(grantsPage([]))
    vi.mocked(usersApi.grantUserProfile).mockResolvedValue([])
    const user = userEvent.setup()
    renderPanel({ allowIndividualGrant: true })
    await user.click(
      await screen.findByRole('button', { name: /aplicar concessões do perfil salvo/i }),
    )
    await waitFor(() =>
      expect(usersApi.grantUserProfile).toHaveBeenCalledWith('user-1', 'role-admin', undefined),
    )
  })

  it('modo manage, applyProfile picker: mostra o seletor de perfil e o campo de expiração', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(grantsPage([]))
    renderPanel({
      applyProfile: { mode: 'picker', profiles: [{ id: 'profile-1', label: 'Financeiro GAV' }] },
      allowIndividualGrant: true,
    })
    expect(
      await screen.findByRole('combobox', { name: /perfil para aplicar/i }),
    ).toBeInTheDocument()
  })

  it('lista uma concessão ativa e permite revogar quando isPagana', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        { permission: 'canIssueVouchers', expiresAt: null, grantedVia: null, grantedBy: null },
      ]),
    )
    vi.mocked(userAccessApi.revokeUserPermission).mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderPanel({ isPagana: true, allowIndividualGrant: true })
    await user.click(await screen.findByRole('button', { name: /remover emitir vouchers/i }))
    await waitFor(() =>
      expect(userAccessApi.revokeUserPermission).toHaveBeenCalledWith('user-1', 'canIssueVouchers'),
    )
  })

  it('sem isPagana: não mostra botão de revogar, mesmo com concessão ativa', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        { permission: 'canIssueVouchers', expiresAt: null, grantedVia: null, grantedBy: null },
      ]),
    )
    renderPanel({ isPagana: false, allowIndividualGrant: true })
    await screen.findByText('canIssueVouchers')
    expect(screen.queryByRole('button', { name: /remover/i })).not.toBeInTheDocument()
  })

  it('isEditingSelf: mostra o aviso, sem formulários nem lista de ações', async () => {
    renderPanel({ isEditingSelf: true, allowIndividualGrant: true })
    expect(
      await screen.findByText(/próprias concessões não podem ser alteradas/i),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /aplicar/i })).not.toBeInTheDocument()
  })

  it('isEditingSelf + variant history: mostra a lista mesmo assim, sem aviso de bloqueio', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        { permission: 'canIssueVouchers', expiresAt: null, grantedVia: null, grantedBy: null },
      ]),
    )
    renderPanel({ variant: 'history', isEditingSelf: true, allowIndividualGrant: false })
    await screen.findByText('canIssueVouchers')
    expect(
      screen.queryByText(/próprias concessões não podem ser alteradas/i),
    ).not.toBeInTheDocument()
  })

  it('variant history: só a lista completa, sem formulários nem revogar', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        { permission: 'canIssueVouchers', expiresAt: null, grantedVia: null, grantedBy: null },
      ]),
    )
    renderPanel({ variant: 'history', isPagana: true, allowIndividualGrant: false })
    await screen.findByText('canIssueVouchers')
    expect(screen.queryByRole('button', { name: /aplicar/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /conceder/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /remover/i })).not.toBeInTheDocument()
  })

  it('variant history lista também concessões expiradas/inativas', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        {
          permission: 'canIssueVouchers',
          expiresAt: new Date(Date.now() - 86_400_000).toISOString(),
          grantedVia: null,
          grantedBy: null,
        },
      ]),
    )
    renderPanel({ variant: 'history', allowIndividualGrant: false })
    expect(await screen.findByText(/expirou em/i)).toBeInTheDocument()
  })

  it('allowIndividualGrant false: esconde o cartão de permissão avulsa, mantém o de aplicar perfil', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(grantsPage([]))
    renderPanel({ allowIndividualGrant: false })
    expect(
      await screen.findByRole('button', { name: /aplicar concessões do perfil salvo/i }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conceder permissão' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('combobox', { name: /permissão para adicionar/i }),
    ).not.toBeInTheDocument()
  })
})
