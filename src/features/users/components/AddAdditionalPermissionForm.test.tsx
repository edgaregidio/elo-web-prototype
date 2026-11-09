import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import {
  API_PERMISSION_CATALOG,
  API_PERMISSION_CATEGORIES,
} from '../../../test/permission-catalog.fixture'
import { notify } from '../../../components/@core/CustomToast'
import { httpError } from '../../../lib/errors/factory'
import type { RemotePermissionDefinition } from '../../auth/permissions/permission-requirement'
import { PERMISSION_FLAGS, type PermissionFlag } from '../../auth/permissions/permissions.catalog'
import { grantUserPermissions } from '../api/user-access-api'
import { AddAdditionalPermissionForm } from './AddAdditionalPermissionForm'

vi.mock('../api/user-access-api', () => ({
  grantUserPermissions: vi.fn(() => Promise.resolve([])),
}))

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

function catalog(requires: Partial<Record<PermissionFlag, PermissionFlag[]>> = {}) {
  return PERMISSION_FLAGS.map((name): RemotePermissionDefinition => ({
    name,
    scope: 'gav',
    channel: 'web',
    exposesMonetaryTotals: false,
    description: '',
    requires: requires[name] ?? [],
  }))
}

function renderForm(
  props: Partial<React.ComponentProps<typeof AddAdditionalPermissionForm>> = {},
  permissionsCatalog = catalog(),
) {
  return renderWithProviders(
    <AddAdditionalPermissionForm
      userId="user-1"
      profileFlags={['canManageUsers']}
      activeGrants={[]}
      isPagana
      {...props}
    />,
    { user: paganaUser({ permissions: ['canManageUsers'] }), permissionsCatalog },
  )
}

const box = (name: string) => screen.getByRole('checkbox', { name: new RegExp(name) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(grantUserPermissions).mockReset().mockResolvedValue([])
})

describe('AddAdditionalPermissionForm — o que se oferece', () => {
  it('não oferece as permissões do perfil atual nem as já adicionais', async () => {
    renderForm({ activeGrants: [{ permission: 'canViewAudit', expiresAt: null }] })
    await screen.findByRole('checkbox', { name: /Emitir vouchers/ })
    expect(screen.queryByRole('checkbox', { name: /Gerenciar usuários/ })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: /Ver trilha de auditoria/ })).toBeNull()
  })

  it('flags restritas ficam desabilitadas, com motivo, para quem não é pagana', async () => {
    renderForm({ isPagana: false })
    const restricted = await screen.findByRole('checkbox', {
      name: /Gerenciar vínculos de empresa/,
    })
    expect(restricted).toBeDisabled()
    expect(screen.getAllByText('Só a Pagana pode conceder.').length).toBeGreaterThan(0)
    expect(box('Emitir vouchers')).toBeEnabled()
  })

  it('o prazo é só do superadmin Pagana: os demais não veem o campo e são apontados ao pedido', async () => {
    renderForm({ isPagana: false })
    await screen.findByRole('checkbox', { name: /Emitir vouchers/ })
    expect(screen.queryByLabelText('Válida até')).toBeNull()
    expect(screen.getByText(/Solicitar permissão temporária/)).toBeInTheDocument()
  })

  it('o superadmin Pagana vê o campo de prazo', async () => {
    renderForm({ isPagana: true })
    expect(await screen.findByLabelText('Válida até')).toBeInTheDocument()
  })

  it('a pagana pode marcar as restritas', async () => {
    renderForm({ isPagana: true })
    expect(
      await screen.findByRole('checkbox', { name: /Gerenciar vínculos de empresa/ }),
    ).toBeEnabled()
  })
})

describe('AddAdditionalPermissionForm — canal (PP-370)', () => {
  it('cada opção mostra o canal da permissão, pelo catálogo da API', async () => {
    // O catálogo da API manda sobre a apresentação local (que diz "web").
    const permissionsCatalog = catalog().map((item) =>
      item.name === 'canIssueVouchers' ? { ...item, channel: 'both' as const } : item,
    )
    renderForm({}, permissionsCatalog)
    const issue = await screen.findByRole('checkbox', { name: /Emitir vouchers/ })
    expect(within(issue.parentElement!).getByText('Aplicativo e portal web')).toBeInTheDocument()
    const audit = box('Ver trilha de auditoria')
    expect(within(audit.parentElement!).getByText('Portal web')).toBeInTheDocument()
  })

  it('o nome acessível do checkbox é só o da permissão; o chip fica ao lado, e clicável', async () => {
    renderForm()
    const issue = await screen.findByRole('checkbox', { name: 'Emitir vouchers' })
    const chip = within(issue.parentElement!).getByText('Portal web')
    expect(chip).toBeVisible()
    // O chip segue clicável como antes (o clique no label marca o checkbox).
    expect(issue).not.toBeChecked()
    fireEvent.click(chip)
    expect(issue).toBeChecked()
  })
})

describe('AddAdditionalPermissionForm — dependências (PP-170)', () => {
  const withDeps = () => catalog({ canIssueVouchers: ['canReadQrCodeAndCode'] })

  it('marcar uma permissão sugere junto o pré-requisito que o usuário não tem', async () => {
    renderForm({}, withDeps())
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    const required = box('Ler QR Code e código')
    expect(required).toBeChecked()
    expect(required).toBeDisabled()
    expect(screen.getByText('Exigida por Emitir vouchers.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
    await waitFor(() =>
      expect(grantUserPermissions).toHaveBeenCalledWith('user-1', {
        permissions: ['canIssueVouchers', 'canReadQrCodeAndCode'],
      }),
    )
  })

  it('desmarcar a dependente solta o pré-requisito sugerido', async () => {
    renderForm({}, withDeps())
    const dependent = await screen.findByRole('checkbox', { name: /Emitir vouchers/ })
    fireEvent.click(dependent)
    fireEvent.click(dependent)
    expect(box('Ler QR Code e código')).not.toBeChecked()
    expect(box('Ler QR Code e código')).toBeEnabled()
  })

  it('pré-requisito que o perfil já dá não é sugerido', async () => {
    renderForm({ profileFlags: ['canManageUsers', 'canReadQrCodeAndCode'] }, withDeps())
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
    await waitFor(() =>
      expect(grantUserPermissions).toHaveBeenCalledWith('user-1', {
        permissions: ['canIssueVouchers'],
      }),
    )
  })

  it('quem não é pagana não marca a dependente cujo pré-requisito é restrito', async () => {
    renderForm({ isPagana: false }, catalog({ canIssueVouchers: ['canManageCompanyMembers'] }))
    expect(await screen.findByRole('checkbox', { name: /Emitir vouchers/ })).toBeDisabled()
  })
})

describe('AddAdditionalPermissionForm — pré-requisito vigente só por pouco tempo', () => {
  const deps = () => catalog({ canIssueVouchers: ['canReadQrCodeAndCode'] })
  const shortLived = [
    { permission: 'canReadQrCodeAndCode' as const, expiresAt: '2031-11-01T00:00:00Z' },
  ]

  it('adicional ativa que vence antes do prazo escolhido (sem prazo) é sugerida de novo', async () => {
    renderForm({ activeGrants: shortLived }, deps())
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    const required = box('Ler QR Code e código')
    expect(required).toBeChecked()
    expect(required).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
    await waitFor(() =>
      expect(grantUserPermissions).toHaveBeenCalledWith('user-1', {
        permissions: ['canIssueVouchers', 'canReadQrCodeAndCode'],
      }),
    )
  })

  it('com prazo escolhido ATÉ o vencimento da adicional ela conta como já tida', async () => {
    renderForm({ activeGrants: shortLived }, deps())
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    fireEvent.change(screen.getByLabelText('Válida até'), { target: { value: '2031-10-01T10:00' } })
    expect(screen.queryByRole('checkbox', { name: /Ler QR Code e código/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
    await waitFor(() =>
      expect(grantUserPermissions).toHaveBeenCalledWith('user-1', {
        permissions: ['canIssueVouchers'],
        expiresAt: new Date('2031-10-01T10:00').toISOString(),
      }),
    )
  })

  it('com prazo depois do vencimento da adicional, ela é sugerida', async () => {
    renderForm({ activeGrants: shortLived }, deps())
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    fireEvent.change(screen.getByLabelText('Válida até'), { target: { value: '2031-12-01T10:00' } })
    expect(box('Ler QR Code e código')).toBeChecked()
  })

  it('flag marcada que passa a ser coberta pelo prazo sai da seleção e não vai no envio', async () => {
    renderForm({
      activeGrants: [{ permission: 'canIssueVouchers', expiresAt: '2031-11-01T00:00:00Z' }],
    })
    // Sem prazo, a adicional curta não cobre: Emitir vouchers é oferecida.
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    fireEvent.click(box('Ver trilha de auditoria'))
    // Com prazo até o vencimento dela, passa a ser já tida e some das opções.
    fireEvent.change(screen.getByLabelText('Válida até'), { target: { value: '2031-10-01T10:00' } })
    expect(screen.queryByRole('checkbox', { name: /Emitir vouchers/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
    await waitFor(() => expect(grantUserPermissions).toHaveBeenCalledTimes(1))
    expect(vi.mocked(grantUserPermissions).mock.calls[0][1].permissions).toEqual(['canViewAudit'])
  })

  it('só a flag que virou coberta marcada: nada a enviar, botão desabilitado', async () => {
    renderForm({
      activeGrants: [{ permission: 'canIssueVouchers', expiresAt: '2031-11-01T00:00:00Z' }],
    })
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    fireEvent.change(screen.getByLabelText('Válida até'), { target: { value: '2031-10-01T10:00' } })
    expect(screen.getByRole('button', { name: 'Adicionar permissões' })).toBeDisabled()
  })

  it('adicional sem prazo cobre qualquer escolha', async () => {
    renderForm({ activeGrants: [{ permission: 'canReadQrCodeAndCode', expiresAt: null }] }, deps())
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    expect(screen.queryByRole('checkbox', { name: /Ler QR Code e código/ })).toBeNull()
  })
})

describe('AddAdditionalPermissionForm — envio', () => {
  it('sem seleção o botão fica desabilitado', async () => {
    renderForm()
    await screen.findByRole('checkbox', { name: /Emitir vouchers/ })
    expect(screen.getByRole('button', { name: 'Adicionar permissões' })).toBeDisabled()
  })

  it('"Válida até" é opcional e vai em ISO quando preenchida (nunca `role`)', async () => {
    renderForm()
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    fireEvent.change(screen.getByLabelText('Válida até'), { target: { value: '2030-05-01T10:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
    await waitFor(() => expect(grantUserPermissions).toHaveBeenCalledTimes(1))
    const body = vi.mocked(grantUserPermissions).mock.calls[0][1]
    expect(body.expiresAt).toBe(new Date('2030-05-01T10:00').toISOString())
    expect(body).not.toHaveProperty('role')
  })

  it('validade no passado trava o envio com aviso', async () => {
    renderForm()
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    fireEvent.change(screen.getByLabelText('Válida até'), { target: { value: '2020-01-01T10:00' } })
    expect(screen.getByText('Escolha uma data futura.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Adicionar permissões' })).toBeDisabled()
  })

  it('data que virou passado entre a escolha e o clique é recusada no envio', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2030-05-01T09:00'))
      renderForm()
      fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
      fireEvent.change(screen.getByLabelText('Válida até'), {
        target: { value: '2030-05-01T09:30' },
      })
      expect(screen.queryByText('Escolha uma data futura.')).toBeNull()
      vi.setSystemTime(new Date('2030-05-01T10:00'))
      fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
      expect(await screen.findByText('Escolha uma data futura.')).toBeInTheDocument()
      expect(screen.getByLabelText('Válida até')).toHaveAttribute('aria-invalid', 'true')
      expect(grantUserPermissions).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('sucesso limpa a seleção e avisa', async () => {
    renderForm()
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(box('Emitir vouchers')).not.toBeChecked()
  })
})

describe('AddAdditionalPermissionForm — recusas da API', () => {
  async function submitWith(error: unknown) {
    vi.mocked(grantUserPermissions).mockRejectedValue(error)
    renderForm()
    fireEvent.click(await screen.findByRole('checkbox', { name: /Emitir vouchers/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
  }

  it('409 PERMISSION_COVERED_BY_PROFILE nomeia as cobertas', async () => {
    await submitWith(
      httpError('user.update', 409, {
        technicalMessage: 'x',
        code: 'PERMISSION_COVERED_BY_PROFILE',
        responseBody: { code: 'PERMISSION_COVERED_BY_PROFILE', permissions: ['canIssueVouchers'] },
      }),
    )
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível adicionar a permissão',
        expect.stringContaining('Emitir vouchers'),
      ),
    )
  })

  it('409 PERMISSION_PREREQUISITE_MISSING pede as exigidas', async () => {
    await submitWith(
      httpError('user.update', 409, {
        technicalMessage: 'x',
        code: 'PERMISSION_PREREQUISITE_MISSING',
        responseBody: {
          code: 'PERMISSION_PREREQUISITE_MISSING',
          permissions: ['canReadQrCodeAndCode'],
        },
      }),
    )
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível adicionar a permissão',
        expect.stringContaining('Ler QR Code e código'),
      ),
    )
  })

  it('403 SUPERADMIN_REQUIRED vira a frase do superadmin', async () => {
    await submitWith(
      httpError('user.update', 403, { technicalMessage: 'x', code: 'SUPERADMIN_REQUIRED' }),
    )
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível adicionar a permissão',
        'Esta ação exige um superadmin Pagana.',
      ),
    )
  })

  it('403 PARTNER_PERMISSIONS_FIXED explica que parceiro segue o perfil', async () => {
    await submitWith(
      httpError('user.update', 403, { technicalMessage: 'x', code: 'PARTNER_PERMISSIONS_FIXED' }),
    )
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível adicionar a permissão',
        expect.stringMatching(/parceiro/i),
      ),
    )
  })

  it('erro sem código não vaza texto técnico', async () => {
    await submitWith(httpError('user.update', 500, { technicalMessage: 'stack trace secreto' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(vi.mocked(notify.error).mock.calls[0][1]).not.toContain('secreto')
    expect(within(document.body).queryByText(/secreto/)).toBeNull()
  })
})

describe('AddAdditionalPermissionForm — catálogo v2 (PP-473)', () => {
  const withApi = (extra: RemotePermissionDefinition[] = []) =>
    renderWithProviders(
      <AddAdditionalPermissionForm
        userId="user-1"
        profileFlags={['canManageUsers']}
        activeGrants={[]}
        isPagana
      />,
      {
        user: paganaUser({ permissions: ['canManageUsers'] }),
        permissionsCatalog: [...API_PERMISSION_CATALOG, ...extra],
        permissionCategories: API_PERMISSION_CATEGORIES,
      },
    )

  it('agrupa as opções pelas categorias da API e não oferece chave v2', async () => {
    withApi()
    const groups = await screen.findAllByTestId('permission-group')
    expect(groups[0]).toHaveAttribute('aria-label', 'Vouchers')
    expect(within(groups[0]).getByRole('checkbox', { name: /Emitir vouchers/ })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /^Ver vouchers e seu histórico$/ })).toBeNull()
    // A legada diz o que inclui, com os rótulos v2 da API.
    expect(within(groups[0]).getAllByText(/^Inclui: /).length).toBeGreaterThan(0)
  })

  it('canCancelVouchers é oferecida no grupo Vouchers e vai no envio', async () => {
    withApi()
    const groups = await screen.findAllByTestId('permission-group')
    const cancel = within(groups[0]).getByRole('checkbox', { name: /Cancelar vouchers/ })
    expect(cancel).toBeEnabled()
    fireEvent.click(cancel)
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar permissões' }))
    await waitFor(() =>
      expect(grantUserPermissions).toHaveBeenCalledWith('user-1', {
        permissions: ['canCancelVouchers'],
      }),
    )
  })

  it('permissão concedível que esta build não conhece aparece em "Outras", no fim', async () => {
    withApi([
      {
        name: 'canDoSomethingNew',
        category: null,
        scope: 'gav',
        channel: 'web',
        exposesMonetaryTotals: false,
        description: 'Do something new',
        requires: [],
        deprecated: true,
        replacedBy: [],
      },
    ])
    const groups = await screen.findAllByTestId('permission-group')
    const last = groups.at(-1)!
    expect(last).toHaveAttribute('aria-label', 'Outras')
    // Legada sem rótulo local nem replacedBy: o código, nunca o inglês da API.
    expect(within(last).getByRole('checkbox', { name: 'canDoSomethingNew' })).toBeInTheDocument()
  })

  it('o pré-requisito vai junto, também o de segundo nível', async () => {
    renderForm(
      { profileFlags: [] },
      catalog({
        canViewDetailedStatement: ['canReadQrCodeAndCode'],
        canReadQrCodeAndCode: ['canViewAudit'],
      }),
    )
    fireEvent.click(await screen.findByRole('checkbox', { name: /Ver extrato detalhado/ }))
    expect(box('Ler QR Code e código')).toBeChecked()
    expect(box('Ver trilha de auditoria')).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: /Adicionar permissões/ }))
    await waitFor(() =>
      expect(grantUserPermissions).toHaveBeenCalledWith('user-1', {
        permissions: ['canViewDetailedStatement', 'canReadQrCodeAndCode', 'canViewAudit'],
      }),
    )
  })

  it('trava a que traria junto um nome que não se concede (v2 antes do PP-474)', async () => {
    const withV2Prerequisite = API_PERMISSION_CATALOG.map((item) =>
      item.name === 'canIssueVouchers' ? { ...item, requires: ['voucher.view'] } : item,
    )
    renderForm({ profileFlags: [] }, withV2Prerequisite)
    const issue = await screen.findByRole('checkbox', { name: /Emitir vouchers/ })
    expect(issue).toBeDisabled()
    expect(
      screen.getByText('Exige uma permissão que não pode ser concedida aqui.'),
    ).toBeInTheDocument()
  })

  it('PP-465: fora da Pagana, a flag de senha que o chamador não tem fica travada', async () => {
    renderForm({ profileFlags: ['canManageUsers'], isPagana: false }, API_PERMISSION_CATALOG)
    const set = await screen.findByRole('checkbox', { name: /Definir senha de outros usuários/ })
    expect(set).toBeDisabled()
    expect(
      screen.getAllByText('Só quem tem esta permissão pode concedê-la.').length,
    ).toBeGreaterThan(0)
  })
})
