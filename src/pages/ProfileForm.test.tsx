import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes } from 'react-router-dom'
import { ProfileForm } from './ProfileForm'
import { createProfile, getProfile, updateProfile } from '../features/profiles/api/profiles-api'
import { ApiError } from '../lib/api/api-error'
import { PERMISSION_FLAGS } from '../features/auth/permissions/permissions.catalog'
import { notify } from '../components/@core/CustomToast'
import type { PermissionProfile } from '../features/profiles/types/profile.types'
import { createTestQueryClient, renderWithProviders, paganaUser } from '../test/renderWithProviders'
import {
  API_PERMISSION_CATALOG,
  API_PERMISSION_CATEGORIES,
} from '../test/permission-catalog.fixture'
import { isAccountOnly } from '../features/users/grant-rules'

vi.mock('../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))
vi.mock('../features/profiles/api/profiles-api', () => ({
  getProfile: vi.fn(),
  createProfile: vi.fn(),
  updateProfile: vi.fn(),
  archiveProfile: vi.fn(),
}))

describe('ProfileForm', () => {
  it('permissão só de conta já marcada aparece e pode ser desmarcada (o perfil volta a salvar)', async () => {
    vi.mocked(getProfile).mockResolvedValueOnce({
      id: 'p-acc',
      name: 'Central',
      kind: 'gav',
      immutable: false,
      permissions: ['canManageUsers', 'canViewTenantWideStatements'],
      userCount: 1,
    } as PermissionProfile)
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { user: paganaUser(), initialEntries: ['/perfis/p-acc'] },
    )
    const box = await screen.findByRole('checkbox', { name: /Ver o extrato do tenant inteiro/i })
    expect(box).toBeChecked()
    expect(box).toBeEnabled()
    await userEvent.click(box)
    expect(
      screen.queryByRole('checkbox', { name: /Ver o extrato do tenant inteiro/i }),
    ).not.toBeInTheDocument()
  })

  it('não oferece permissão só de conta (canViewTenantWideStatements): a API recusa perfil com ela', async () => {
    renderWithProviders(<ProfileForm />, { user: paganaUser() })
    expect(
      await screen.findByRole('checkbox', { name: /Gerenciar dados mestres/i }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('checkbox', { name: /Ver o extrato do tenant inteiro/i }),
    ).not.toBeInTheDocument()
  })

  it('blocks GAV permissions for a partner profile', async () => {
    renderWithProviders(<ProfileForm />, { user: paganaUser() })
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'partner')
    expect(screen.getByRole('checkbox', { name: /Gerenciar dados mestres/i })).toBeDisabled()
  })

  it('unticks GAV permissions already selected when the profile becomes a partner one', async () => {
    renderWithProviders(<ProfileForm />, { user: paganaUser() })
    const gavFlag = screen.getByRole('checkbox', { name: /Gerenciar dados mestres/i })
    await userEvent.click(gavFlag)
    expect(gavFlag).toBeChecked()

    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'partner')

    // Left ticked, it would be disabled (so impossible to untick) and sent
    // to an API that refuses it for a partner profile.
    expect(gavFlag).not.toBeChecked()
    expect(gavFlag).toBeDisabled()
  })
})

describe('ProfileForm — edição de um perfil existente (PP-368)', () => {
  const profile: PermissionProfile = {
    id: 'p1',
    name: 'OPERADOR',
    label: 'Operador',
    description: 'Opera',
    kind: 'gav',
    immutable: false,
    permissions: ['canReadQrCodeAndCode'],
    userCount: 3,
  }
  const renderEditing = () =>
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { user: paganaUser(), initialEntries: ['/perfis/p1'] },
    )

  beforeEach(() => {
    vi.mocked(getProfile).mockReset().mockResolvedValue(profile)
    vi.mocked(updateProfile)
      .mockReset()
      .mockResolvedValue({ ...profile, affectedUsers: 3 })
  })

  it('mudando as permissões, abre o modal com o diff e só salva ao confirmar', async () => {
    renderEditing()
    await screen.findByDisplayValue('Operador')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver histórico mensal/i }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Ler QR Code e código/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))

    expect(
      screen.getByText('Esta alteração vale agora para 3 usuários e encerra as sessões deles'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('profile-added')).toHaveTextContent('Ver histórico mensal')
    expect(screen.getByTestId('profile-removed')).toHaveTextContent('Ler QR Code e código')
    expect(updateProfile).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))
    await waitFor(() =>
      // Só o que mudou: rótulo e descrição intactos não vão.
      expect(updateProfile).toHaveBeenCalledWith('p1', {
        permissions: ['canViewMonthlyHistory'],
      }),
    )
  })

  it('refetch no meio da edição: o diff compara com o que está gravado agora, e o rascunho fica', async () => {
    const queryClient = createTestQueryClient()
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { user: paganaUser(), initialEntries: ['/perfis/p1'], queryClient },
    )
    await screen.findByDisplayValue('Operador')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver histórico mensal/i }))

    // Outro administrador acrescentou a trilha de auditoria ao perfil: salvar o
    // rascunho (que não a tem) a TIRA de todos, e a confirmação tem de dizer.
    vi.mocked(getProfile).mockResolvedValue({
      ...profile,
      permissions: ['canReadQrCodeAndCode', 'canViewAudit'],
    })
    await queryClient.invalidateQueries({ queryKey: ['profiles', 'detail', 'p1'] })
    await waitFor(() => expect(getProfile).toHaveBeenCalledTimes(2))
    // O rascunho não foi apagado pelo refetch.
    expect(screen.getByRole('checkbox', { name: /Ver histórico mensal/i })).toBeChecked()

    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByTestId('profile-added')).toHaveTextContent('Ver histórico mensal')
    expect(screen.getByTestId('profile-removed')).toHaveTextContent('Ver trilha de auditoria')
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('409 ao salvar relê o perfil, e a próxima confirmação usa a base nova', async () => {
    vi.mocked(updateProfile).mockRejectedValueOnce(
      new ApiError({ status: 409, message: 'conflict' }),
    )
    renderEditing()
    await screen.findByDisplayValue('Operador')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver histórico mensal/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    vi.mocked(getProfile).mockResolvedValue({
      ...profile,
      permissions: ['canReadQrCodeAndCode', 'canViewAudit'],
    })
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))
    await waitFor(() => expect(getProfile).toHaveBeenCalledTimes(2))

    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    await waitFor(() =>
      expect(screen.getByTestId('profile-removed')).toHaveTextContent('Ver trilha de auditoria'),
    )
  })

  it.each([
    ['quem edita tem o perfil', { id: 'p1', name: 'OPERADOR' }, true],
    ['quem edita tem outro perfil', { id: 'outro', name: 'ADMIN' }, false],
  ])('%s: aviso de sessão própria = %s', async (_, role, warned) => {
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { user: paganaUser({ role }), initialEntries: ['/perfis/p1'] },
    )
    await screen.findByDisplayValue('Operador')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver histórico mensal/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    const notice = screen.queryByText('Inclusive a sua: você precisará entrar de novo.')
    expect(Boolean(notice)).toBe(warned)
  })

  it('perfil de parceiro legado com flag da GAV: a flag marcada pode ser desmarcada e o salvar segue', async () => {
    vi.mocked(getProfile).mockResolvedValue({
      ...profile,
      kind: 'partner',
      permissions: ['canReadQrCodeAndCode', 'canManageMasterData'],
    })
    renderEditing()
    await screen.findByDisplayValue('Operador')
    const legacy = screen.getByRole('checkbox', { name: /Gerenciar dados mestres/i })
    expect(legacy).toBeChecked()
    expect(legacy).toBeEnabled()
    await userEvent.click(legacy)
    expect(legacy).not.toBeChecked()
    // Desmarcada, volta a valer a regra: não se marca de novo.
    expect(legacy).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))
    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith('p1', {
        permissions: ['canReadQrCodeAndCode'],
      }),
    )
  })

  it('cancelar o modal não salva', async () => {
    renderEditing()
    await screen.findByDisplayValue('Operador')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver histórico mensal/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(updateProfile).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('só rótulo: salva direto, sem modal, mandando só o rótulo', async () => {
    renderEditing()
    const label = await screen.findByDisplayValue('Operador')
    await userEvent.type(label, ' regional')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith('p1', {
        label: 'Operador regional',
      }),
    )
  })

  it('só rótulo depois de outro administrador mudar as permissões: não as reescreve nem pede confirmação', async () => {
    const queryClient = createTestQueryClient()
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { user: paganaUser(), initialEntries: ['/perfis/p1'], queryClient },
    )
    const label = await screen.findByDisplayValue('Operador')
    vi.mocked(getProfile).mockResolvedValue({
      ...profile,
      permissions: ['canReadQrCodeAndCode', 'canViewAudit'],
    })
    await queryClient.invalidateQueries({ queryKey: ['profiles', 'detail', 'p1'] })
    await waitFor(() => expect(getProfile).toHaveBeenCalledTimes(2))

    await userEvent.type(label, ' regional')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith('p1', {
        label: 'Operador regional',
      }),
    )
  })

  it('409 PERMISSION_REQUIRED_BY_GRANTED: fecha o modal e explica sem vazar o texto do servidor', async () => {
    vi.mocked(updateProfile).mockRejectedValue(
      new ApiError({
        message: 'raw backend text',
        status: 409,
        code: 'PERMISSION_REQUIRED_BY_GRANTED',
      }),
    )
    renderEditing()
    await screen.findByDisplayValue('Operador')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ler QR Code e código/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))

    await waitFor(() => expect(updateProfile).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível salvar o perfil',
        'Outra permissão deste perfil, ou a concessão adicional de algum usuário, depende de uma permissão que você tirou. Mantenha a permissão ou revogue a dependente antes.',
      ),
    )
  })

  describe('409 PERMISSION_REQUIRED_BY_GRANTED nomeia os dependentes (PP-365)', () => {
    const BASE =
      'Outra permissão deste perfil, ou a concessão adicional de algum usuário, depende de uma permissão que você tirou. Mantenha a permissão ou revogue a dependente antes.'
    async function saveRefusedWith(responseBody: unknown) {
      vi.mocked(updateProfile).mockRejectedValue(
        new ApiError({
          message: 'raw',
          status: 409,
          code: 'PERMISSION_REQUIRED_BY_GRANTED',
          responseBody,
        }),
      )
      renderEditing()
      await screen.findByDisplayValue('Operador')
      await userEvent.click(screen.getByRole('checkbox', { name: /Ler QR Code e código/i }))
      await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))
      await waitFor(() => expect(notify.error).toHaveBeenCalled())
      return vi.mocked(notify.error).mock.calls.at(-1)![1] as string
    }
    beforeEach(() => vi.mocked(notify.error).mockClear())

    it('users: acrescenta os nomes, sem ids', async () => {
      const message = await saveRefusedWith({
        code: 'PERMISSION_REQUIRED_BY_GRANTED',
        users: [
          { id: 'uuid-1', name: 'Ana' },
          { id: 'uuid-2', name: 'Bruno' },
        ],
      })
      expect(message).toBe(`${BASE} Usuários com concessão adicional: Ana, Bruno.`)
      expect(message).not.toContain('uuid')
    })

    it('lista longa: limita a 5 e diz "e mais N"', async () => {
      const users = Array.from({ length: 8 }, (_, i) => ({
        id: `id-${i}`,
        name: `Pessoa ${i + 1}`,
      }))
      const message = await saveRefusedWith({ code: 'PERMISSION_REQUIRED_BY_GRANTED', users })
      expect(message).toContain('Pessoa 1, Pessoa 2, Pessoa 3, Pessoa 4, Pessoa 5 e mais 3.')
      expect(message).not.toContain('Pessoa 6')
    })

    it('permissions: acrescenta os rótulos, nunca o código', async () => {
      const message = await saveRefusedWith({
        code: 'PERMISSION_REQUIRED_BY_GRANTED',
        permissions: ['canViewMonthlyHistory'],
      })
      expect(message).toBe(`${BASE} Permissões que dependem dela: Ver histórico mensal.`)
      expect(message).not.toContain('canViewMonthlyHistory')
    })

    it('sem users nem permissions: só a frase fixa', async () => {
      const message = await saveRefusedWith({ code: 'PERMISSION_REQUIRED_BY_GRANTED' })
      expect(message).toBe(BASE)
    })
  })
})

describe('ProfileForm — criação de um perfil', () => {
  it('criar um perfil não pede confirmação', async () => {
    vi.mocked(getProfile).mockReset()
    renderWithProviders(<ProfileForm />, { user: paganaUser() })
    await userEvent.type(screen.getByLabelText('Nome'), 'novo')
    await userEvent.type(screen.getByLabelText('Rótulo'), 'Novo')
    await userEvent.type(screen.getByLabelText('Descrição'), 'd')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver histórico mensal/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    await waitFor(() => expect(createProfile).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('duplo envio com o salvamento em curso não dispara um segundo POST', async () => {
    vi.mocked(createProfile)
      .mockReset()
      .mockReturnValue(new Promise(() => {}))
    renderWithProviders(<ProfileForm />, { user: paganaUser() })
    await userEvent.type(screen.getByLabelText('Nome'), 'novo')
    await userEvent.type(screen.getByLabelText('Rótulo'), 'Novo')
    await userEvent.type(screen.getByLabelText('Descrição'), 'd')
    const form = screen.getByRole('button', { name: 'Salvar perfil' }).closest('form')!
    fireEvent.submit(form)
    await waitFor(() => expect(createProfile).toHaveBeenCalledTimes(1))
    fireEvent.submit(form)
    expect(createProfile).toHaveBeenCalledTimes(1)
  })

  describe('canValidateVouchers é de parceiro (PP-365)', () => {
    it('fica desabilitada num perfil GAV, com a explicação', async () => {
      renderWithProviders(<ProfileForm />, { user: paganaUser() })
      expect(screen.getByRole('checkbox', { name: /Validar vouchers/i })).toBeDisabled()
      expect(screen.getByText('Exclusiva de perfis de parceiro.')).toBeInTheDocument()
    })

    it('ao voltar o tipo para GAV, desmarca a flag escolhida como parceiro', async () => {
      renderWithProviders(<ProfileForm />, {
        user: paganaUser(),
        permissionsCatalog: PERMISSION_FLAGS.map((name) => ({
          name,
          scope: name === 'canValidateVouchers' ? 'partner' : 'gav',
          channel: 'web',
          exposesMonetaryTotals: false,
          description: '',
        })),
      })
      await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'partner')
      const flag = screen.getByRole('checkbox', { name: /Validar vouchers/i })
      await userEvent.click(flag)
      expect(flag).toBeChecked()

      await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'gav')

      expect(flag).not.toBeChecked()
      expect(flag).toBeDisabled()
    })
  })
})

describe('ProfileForm — catálogo v2 (PP-473)', () => {
  const withApi = {
    user: paganaUser(),
    permissionsCatalog: API_PERMISSION_CATALOG,
    permissionCategories: API_PERMISSION_CATEGORIES,
  }

  it('agrupa as concedíveis pelas categorias, na ordem da API, com cabeçalho', async () => {
    renderWithProviders(<ProfileForm />, withApi)
    const groups = await screen.findAllByTestId('permission-group')
    const labels = groups.map((group) => group.getAttribute('aria-label'))
    // As categorias com alguma legada, na ordem de GET /permissions/categories.
    const order = API_PERMISSION_CATEGORIES.map((category) => category.label)
    expect(labels).toEqual([...labels].sort((a, b) => order.indexOf(a!) - order.indexOf(b!)))
    expect(labels.slice(0, 3)).toEqual(['Vouchers', 'Validação', 'Exceções'])
    const validation = groups.find((group) => group.getAttribute('aria-label') === 'Validação')!
    expect(within(validation).getByRole('heading', { name: 'Validação' })).toBeInTheDocument()
    expect(
      within(validation).getByRole('checkbox', { name: /Validar vouchers/ }),
    ).toBeInTheDocument()
  })

  it('não oferece chave v2 (a API só concede legadas até o PP-474)', async () => {
    renderWithProviders(<ProfileForm />, withApi)
    await screen.findAllByTestId('permission-group')
    // `description` da v2 aparece só como "Inclui: …", nunca como opção.
    expect(screen.queryByRole('checkbox', { name: /^Ver vouchers e seu histórico/ })).toBeNull()
    // Nem a só de conta (PP-759): perfil nenhum a leva.
    expect(screen.getAllByRole('checkbox')).toHaveLength(
      API_PERMISSION_CATALOG.filter((item) => item.deprecated && !isAccountOnly(item.name)).length,
    )
  })

  it('canCancelVouchers aparece em Vouchers e entra no perfil salvo', async () => {
    vi.mocked(createProfile)
      .mockReset()
      .mockResolvedValue({} as PermissionProfile)
    renderWithProviders(<ProfileForm />, withApi)
    const vouchers = await screen.findByRole('region', { name: 'Vouchers' })
    const cancel = within(vouchers).getByRole('checkbox', { name: /Cancelar vouchers/ })
    expect(cancel).toBeEnabled()
    await userEvent.type(screen.getByLabelText('Nome'), 'novo')
    await userEvent.type(screen.getByLabelText('Rótulo'), 'Novo')
    await userEvent.type(screen.getByLabelText('Descrição'), 'd')
    await userEvent.click(cancel)
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    await waitFor(() => expect(createProfile).toHaveBeenCalledTimes(1))
    expect(vi.mocked(createProfile).mock.calls[0][0].permissions).toEqual(['canCancelVouchers'])
  })

  it('marcar uma permissão marca junto o pré-requisito, travado com o motivo', async () => {
    vi.mocked(createProfile)
      .mockReset()
      .mockResolvedValue({} as PermissionProfile)
    renderWithProviders(<ProfileForm />, withApi)
    const detailed = await screen.findByRole('checkbox', { name: /Ver extrato detalhado/ })
    const read = screen.getByRole('checkbox', { name: /Ler QR Code e código/ })
    await userEvent.click(detailed)
    expect(read).toBeChecked()
    expect(read).toBeDisabled()
    expect(screen.getByText('Exigida por Ver extrato detalhado.')).toBeInTheDocument()

    // Tirar a dependente tira junto o pré-requisito que veio com ela.
    await userEvent.click(detailed)
    expect(read).not.toBeChecked()
    expect(read).toBeEnabled()
  })

  it('perfil com uma permissão que o catálogo não traz: aparece em "Outras" e pode sair', async () => {
    const profile: PermissionProfile = {
      id: 'p9',
      name: 'X',
      label: 'X',
      description: 'X',
      kind: 'gav',
      immutable: false,
      permissions: ['canViewAudit', 'canNuncaVista'],
    }
    vi.mocked(getProfile).mockReset().mockResolvedValue(profile)
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { ...withApi, initialEntries: ['/perfis/p9'] },
    )
    const other = await screen.findByRole('region', { name: 'Outras' })
    const unknown = within(other).getByRole('checkbox', { name: /canNuncaVista/ })
    expect(unknown).toBeChecked()
    await userEvent.click(unknown)
    expect(unknown).not.toBeChecked()
  })

  it('perfil com uma chave v2 gravada: aparece (no grupo dela) e pode sair', async () => {
    const profile: PermissionProfile = {
      id: 'p8',
      name: 'Y',
      label: 'Y',
      description: 'Y',
      kind: 'gav',
      immutable: false,
      permissions: ['voucher.view'],
    }
    vi.mocked(getProfile).mockReset().mockResolvedValue(profile)
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { ...withApi, initialEntries: ['/perfis/p8'] },
    )
    const v2 = await screen.findByRole('checkbox', { name: /^Ver vouchers e seu histórico/ })
    expect(v2).toBeChecked()
    await userEvent.click(v2)
    expect(v2).not.toBeChecked()
  })

  it('não deixa marcar uma permissão cujo pré-requisito o tipo de perfil recusa', async () => {
    const catalog = API_PERMISSION_CATALOG.map((item) =>
      item.name === 'canIssueVouchers' ? { ...item, requires: ['canViewAudit'] } : item,
    )
    renderWithProviders(<ProfileForm />, { ...withApi, permissionsCatalog: catalog })
    await screen.findAllByTestId('permission-group')
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'partner')
    expect(screen.getByRole('checkbox', { name: /Emitir vouchers/ })).toBeDisabled()
    expect(screen.getByText('Exige uma permissão que este perfil não aceita.')).toBeInTheDocument()
  })

  it('tirar um pré-requisito que o tipo recusa tira junto as que dependem dele', async () => {
    const catalog = API_PERMISSION_CATALOG.map((item) =>
      item.name === 'canIssueVouchers' ? { ...item, requires: ['canViewAudit'] } : item,
    )
    const profile: PermissionProfile = {
      id: 'p7',
      name: 'Z',
      label: 'Z',
      description: 'Z',
      kind: 'partner',
      immutable: false,
      permissions: ['canIssueVouchers', 'canViewAudit'],
    }
    vi.mocked(getProfile).mockReset().mockResolvedValue(profile)
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { ...withApi, permissionsCatalog: catalog, initialEntries: ['/perfis/p7'] },
    )
    const audit = await screen.findByRole('checkbox', { name: /Ver trilha de auditoria/ })
    const issue = screen.getByRole('checkbox', { name: /Emitir vouchers/ })
    expect(audit).toBeEnabled()
    await userEvent.click(audit)
    expect(audit).not.toBeChecked()
    expect(issue).not.toBeChecked()
    expect(notify.warning).toHaveBeenCalledWith(
      'Permissões retiradas junto',
      expect.stringContaining('Emitir vouchers'),
    )
  })

  it('desmarcar desfaz o marcar: os pré-requisitos que vieram junto saem', async () => {
    renderWithProviders(<ProfileForm />, withApi)
    const detailed = await screen.findByRole('checkbox', { name: /Ver extrato detalhado/ })
    const read = screen.getByRole('checkbox', { name: /Ler QR Code e código/ })
    await userEvent.click(detailed)
    expect(read).toBeChecked()
    await userEvent.click(detailed)
    expect(read).not.toBeChecked()
  })

  it('o pré-requisito marcado à mão antes fica quando a dependente sai', async () => {
    renderWithProviders(<ProfileForm />, withApi)
    const read = await screen.findByRole('checkbox', { name: /Ler QR Code e código/ })
    const detailed = screen.getByRole('checkbox', { name: /Ver extrato detalhado/ })
    await userEvent.click(read)
    await userEvent.click(detailed)
    await userEvent.click(detailed)
    expect(read).toBeChecked()
  })

  it('permissão gravada fora do catálogo continua na grade depois de desmarcada', async () => {
    const profile: PermissionProfile = {
      id: 'p6',
      name: 'W',
      label: 'W',
      description: 'W',
      kind: 'gav',
      immutable: false,
      permissions: ['canNuncaVista'],
    }
    vi.mocked(getProfile).mockReset().mockResolvedValue(profile)
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { ...withApi, initialEntries: ['/perfis/p6'] },
    )
    // Fora do catálogo: continua visível depois de sair, mas não volta (a API
    // não conhece o nome e recusaria o perfil).
    const unknown = await screen.findByRole('checkbox', { name: /canNuncaVista/ })
    await userEvent.click(unknown)
    const after = screen.getByRole('checkbox', { name: /canNuncaVista/ })
    expect(after).not.toBeChecked()
    expect(after).toBeDisabled()
    expect(screen.getByText('Não existe mais no catálogo de permissões.')).toBeInTheDocument()
  })

  it('trocar o tipo para parceiro tira a da GAV, avisa das dependentes e limpa os automáticos', async () => {
    vi.mocked(notify.warning).mockClear()
    renderWithProviders(<ProfileForm />, withApi)
    const detailed = await screen.findByRole('checkbox', { name: /Ver extrato detalhado/ })
    const read = screen.getByRole('checkbox', { name: /Ler QR Code e código/ })
    await userEvent.click(detailed)
    expect(read).toBeChecked()
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'partner')
    expect(detailed).not.toBeChecked()
    // O automático que só a da GAV exigia sai junto.
    expect(read).not.toBeChecked()
  })

  it('perfil com chave v2 gravada: re-marcar não traz pré-requisito v2 inconcedível', async () => {
    const profile: PermissionProfile = {
      id: 'p5',
      name: 'V',
      label: 'V',
      description: 'V',
      kind: 'gav',
      immutable: false,
      permissions: ['voucher.issueCorporate'],
    }
    vi.mocked(getProfile).mockReset().mockResolvedValue(profile)
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { ...withApi, initialEntries: ['/perfis/p5'] },
    )
    const v2 = await screen.findByRole('checkbox', { name: /^Emitir voucher corporativo/ })
    await userEvent.click(v2)
    expect(v2).not.toBeChecked()
    expect(v2).toBeDisabled()
  })

  it('nada some por `scope`: a da GAV fica visível (desabilitada, com o motivo) num perfil de parceiro', async () => {
    renderWithProviders(<ProfileForm />, withApi)
    await screen.findAllByTestId('permission-group')
    const total = screen.getAllByRole('checkbox').length
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'partner')
    expect(screen.getAllByRole('checkbox')).toHaveLength(total)
    expect(screen.getByRole('checkbox', { name: /Ver trilha de auditoria/ })).toBeDisabled()
    expect(screen.getAllByText('Exclusiva de perfis da central GAV.').length).toBeGreaterThan(0)
  })

  it('sem as categorias (a rota falhou), a grade abre num grupo único, sem cabeçalho', async () => {
    renderWithProviders(<ProfileForm />, {
      user: paganaUser(),
      permissionsCatalog: API_PERMISSION_CATALOG,
    })
    expect(await screen.findByRole('checkbox', { name: /Validar vouchers/ })).toBeInTheDocument()
    expect(screen.queryAllByTestId('permission-group')).toHaveLength(0)
  })
})
