import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { UserGrantsPanel } from './UserGrantsPanel'
import * as userAccessApi from '../api/user-access-api'
import type { PermissionGrant } from '../types/user.types'
import type { PageResult } from '../../../types/pagination.types'
import { userGrantsKey } from '../user-grants'
import { renderWithProviders } from '../../../test/renderWithProviders'
import { API_PERMISSION_CATALOG } from '../../../test/permission-catalog.fixture'
import { httpError } from '../../../lib/errors/factory'
import { notify } from '../../../components/@core/CustomToast'

vi.mock('../api/user-access-api')
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

function grantsPage(items: PermissionGrant[]): PageResult<PermissionGrant> {
  return { items, total: items.length, limit: 50, offset: 0 }
}

let lastQueryClient: QueryClient

function renderPanel(
  overrides: Partial<Parameters<typeof UserGrantsPanel>[0]> = {},
  options: { permissionsCatalog?: typeof API_PERMISSION_CATALOG } = {},
) {
  // Sem retry: o teste de falha veria o erro só depois dos 3 retries padrão.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  lastQueryClient = queryClient
  // `renderWithProviders`: o painel lê rótulo e canal do catálogo da API
  // (`usePermissionPresentation`), que precisa do AuthProvider.
  return renderWithProviders(
    <UserGrantsPanel
      userId="user-1"
      isEditingSelf={false}
      isPagana={false}
      variant="manage"
      permissionOptions={[{ name: 'canIssueVouchers', label: 'Emitir vouchers' }]}
      // Sem default de verdade (o componente não tem um) — só para o TS
      // aceitar o spread de um `Partial`; todo teste abaixo passa o seu
      // próprio valor explicitamente em `overrides`, nunca depende deste.
      allowIndividualGrant={false}
      {...overrides}
    />,
    { queryClient, ...options },
  )
}

describe('UserGrantsPanel', () => {
  beforeEach(() => {
    // `notify` é mock do módulo inteiro: sem limpar, um teste veria as
    // chamadas dos anteriores.
    vi.mocked(notify.error).mockClear()
    vi.mocked(notify.success).mockClear()
  })

  // Sync T27: desde o PP-367 (main) o perfil governa o usuário e
  // `POST /users/:id/grants/profile` responde 410 — o cartão "Aplicar perfil"
  // saiu do painel, com o seletor de perfil do modo picker.
  it('modo manage não oferece mais aplicar perfil nem seletor de perfil (PP-367)', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(grantsPage([]))
    renderPanel({ allowIndividualGrant: true })
    expect(await screen.findByRole('button', { name: 'Conceder permissão' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /aplicar/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: /perfil/i })).not.toBeInTheDocument()
  })

  it('conceder permissão avulsa manda só a permissão escolhida', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(grantsPage([]))
    vi.mocked(userAccessApi.grantUserPermissions).mockResolvedValue([])
    const user = userEvent.setup()
    renderPanel({ allowIndividualGrant: true })
    await user.selectOptions(
      await screen.findByRole('combobox', { name: /permissão para adicionar/i }),
      'canIssueVouchers',
    )
    await user.click(screen.getByRole('button', { name: 'Conceder permissão' }))
    await waitFor(() =>
      expect(userAccessApi.grantUserPermissions).toHaveBeenCalledWith('user-1', {
        permissions: ['canIssueVouchers'],
        expiresAt: undefined,
      }),
    )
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

  // Sync T27: o que veio da main (ConvertUserButton, adicionais, troca de
  // perfil) invalida a raiz `userGrantsKey`; o painel tem de morar sob ela.
  it('reler as concessões da conta pela raiz userGrantsKey refaz a leitura do painel', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(grantsPage([]))
    vi.mocked(userAccessApi.listUserGrants).mockClear()
    renderPanel({ allowIndividualGrant: false })
    await waitFor(() => expect(userAccessApi.listUserGrants).toHaveBeenCalledTimes(1))
    await lastQueryClient.invalidateQueries({ queryKey: userGrantsKey('user-1') })
    await waitFor(() => expect(userAccessApi.listUserGrants).toHaveBeenCalledTimes(2))
  })

  it('sem concessão ativa e sem cartão de avulsa, o vazio não manda aplicar perfil', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(grantsPage([]))
    renderPanel({ allowIndividualGrant: false })
    expect(await screen.findByText('Nenhuma concessão ativa.')).toBeInTheDocument()
    expect(screen.queryByText(/Aplique um perfil/)).not.toBeInTheDocument()
  })

  it('allowIndividualGrant false: o modo manage fica só com a lista, sem cartão nenhum', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        { permission: 'canIssueVouchers', expiresAt: null, grantedVia: null, grantedBy: null },
      ]),
    )
    renderPanel({ allowIndividualGrant: false })
    await screen.findByText('canIssueVouchers')
    expect(screen.queryByRole('button', { name: /aplicar/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conceder permissão' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('combobox', { name: /permissão para adicionar/i }),
    ).not.toBeInTheDocument()
  })

  it('manage pede só as vigentes (status=ACTIVE) e não mostra revogada como ativa', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        {
          permission: 'canIssueVouchers',
          expiresAt: null,
          grantedVia: null,
          grantedBy: null,
          revokedAt: '2026-10-20T15:00:00.000Z',
          status: 'REVOKED',
        },
      ]),
    )
    renderPanel({ isPagana: true, allowIndividualGrant: true })
    await waitFor(() =>
      expect(userAccessApi.listUserGrants).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ status: 'ACTIVE' }),
      ),
    )
    expect(
      screen.queryByRole('button', { name: /remover emitir vouchers/i }),
    ).not.toBeInTheDocument()
  })

  it('history lê todas as páginas, não só a primeira', async () => {
    const row = (n: number): PermissionGrant => ({
      id: `g${n}`,
      permission: 'canIssueVouchers',
      expiresAt: null,
      grantedVia: null,
      grantedBy: null,
    })
    vi.mocked(userAccessApi.listUserGrants).mockImplementation(async (_id, params = {}) => {
      const offset = params.offset ?? 0
      return offset === 0
        ? { items: [row(1), row(2)], total: 3, limit: 2, offset: 0 }
        : { items: [row(3)], total: 3, limit: 2, offset }
    })
    renderPanel({ variant: 'history', allowIndividualGrant: false })
    await waitFor(() => expect(screen.getAllByText('canIssueVouchers')).toHaveLength(3))
  })

  it('falha na leitura: mostra o erro com "Tentar de novo", não uma lista vazia muda', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockRejectedValue(new Error('boom'))
    renderPanel({ isPagana: true, allowIndividualGrant: true })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
    expect(screen.queryByText(/Nenhuma concessão/)).not.toBeInTheDocument()
  })

  it('canal: o do catálogo; sem catálogo nem canal na concessão, nenhum selo inventado', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        { permission: 'canIssueVouchers', expiresAt: null, grantedVia: null, grantedBy: null },
        { permission: 'canSumiu', expiresAt: null, grantedVia: null, grantedBy: null },
        {
          permission: 'canOutraSumida',
          expiresAt: null,
          grantedVia: null,
          grantedBy: null,
          channel: 'app',
        },
      ]),
    )
    renderPanel(
      { isPagana: true, variant: 'history' },
      { permissionsCatalog: API_PERMISSION_CATALOG },
    )
    await screen.findAllByText('canSumiu')
    // canIssueVouchers é `web` no catálogo da API.
    expect(screen.getAllByText('Portal web')).toHaveLength(1)
    // Fora do catálogo, com canal na concessão: o da concessão.
    expect(screen.getAllByText('Aplicativo')).toHaveLength(1)
    // Fora do catálogo e sem canal: sem selo, nunca "os dois".
    expect(screen.queryByText('Aplicativo e portal web')).not.toBeInTheDocument()
  })

  it('409 PERMISSION_REQUIRED_BY_GRANTED na revogação nomeia as dependentes', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        { permission: 'canReadQrCodeAndCode', expiresAt: null, grantedVia: null, grantedBy: null },
      ]),
    )
    vi.mocked(userAccessApi.revokeUserPermission).mockRejectedValue(
      httpError('user.revokeGrant', 409, {
        technicalMessage: 'required',
        code: 'PERMISSION_REQUIRED_BY_GRANTED',
        responseBody: { code: 'PERMISSION_REQUIRED_BY_GRANTED', permissions: ['canIssueVouchers'] },
      }),
    )
    const user = userEvent.setup()
    renderPanel({ isPagana: true }, { permissionsCatalog: API_PERMISSION_CATALOG })
    await user.click(await screen.findByRole('button', { name: /remover ler qr code/i }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível remover a permissão',
        expect.stringContaining('Emitir vouchers'),
      ),
    )
  })

  it('origem: manual e pedido aprovado vêm de `origin`, nunca "Perfil: manual" nem o id do pedido', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        {
          permission: 'canIssueVouchers',
          expiresAt: null,
          grantedVia: 'manual',
          grantedBy: null,
          origin: { kind: 'manual' },
        },
        {
          permission: 'canViewAudit',
          expiresAt: null,
          grantedVia: 'request:8c1e6f0a-2b7d-4c55-9a43-1f0e2d3c4b5a',
          grantedBy: null,
          origin: { kind: 'request', requestId: '8c1e6f0a-2b7d-4c55-9a43-1f0e2d3c4b5a' },
        },
      ]),
    )
    renderPanel({ variant: 'history' })
    expect(await screen.findByText('Concessão manual')).toBeInTheDocument()
    expect(screen.getByText('Por pedido aprovado')).toBeInTheDocument()
    expect(screen.queryByText(/Perfil: /)).not.toBeInTheDocument()
    expect(screen.queryByText(/8c1e6f0a/)).not.toBeInTheDocument()
  })

  it('origem legacy: sem selo (origem não confiável), nem o nome nem o id; sem `origin` (API antiga): o texto de antes', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        {
          permission: 'canIssueVouchers',
          expiresAt: null,
          grantedVia: 'Gerente',
          grantedBy: null,
          origin: { kind: 'legacy' },
        },
        {
          permission: 'canManageUsers',
          expiresAt: null,
          // `request:` com id que não é UUID: a API devolve `legacy`.
          grantedVia: 'request:abc',
          grantedBy: null,
          origin: { kind: 'legacy' },
        },
        { permission: 'canViewAudit', expiresAt: null, grantedVia: 'Auditor', grantedBy: null },
        { permission: 'canValidateVouchers', expiresAt: null, grantedVia: null, grantedBy: null },
      ]),
    )
    renderPanel({ variant: 'history' })
    expect(await screen.findByText('Perfil: Auditor')).toBeInTheDocument()
    // API antiga, sem `origin` e sem `grantedVia`: "Individual", como antes
    // (e só ela: as legacy não caem nesse texto).
    expect(screen.getAllByText('Individual')).toHaveLength(1)
    // As duas legacy aparecem, só sem selo de origem.
    expect(screen.getByText('canIssueVouchers')).toBeInTheDocument()
    expect(screen.getByText('canManageUsers')).toBeInTheDocument()
    expect(screen.queryByText('Perfil: Gerente')).not.toBeInTheDocument()
    expect(screen.queryByText(/request:/)).not.toBeInTheDocument()
    // Com canal (catálogo de teste: `web`), a linha de selos existe.
    expect(screen.getAllByTestId('grant-chips')).toHaveLength(4)
  })

  it('sem canal nem origem, a concessão não ganha linha de selos vazia', async () => {
    vi.mocked(userAccessApi.listUserGrants).mockResolvedValue(
      grantsPage([
        {
          permission: 'canForaDoCatalogo',
          expiresAt: null,
          grantedVia: null,
          grantedBy: null,
          origin: { kind: 'legacy' },
        },
      ]),
    )
    // Catálogo vazio: nenhuma permissão tem canal, e a concessão não traz um.
    renderPanel({ variant: 'history' }, { permissionsCatalog: [] })
    await screen.findAllByText('canForaDoCatalogo')
    expect(screen.queryByTestId('grant-chips')).toBeNull()
  })
})
