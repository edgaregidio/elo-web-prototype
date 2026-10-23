import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createTestQueryClient,
  paganaUser,
  renderWithProviders,
} from '../../../test/renderWithProviders'
import { ConvertUserButton } from './ConvertUserButton'
import { convertUser } from '../api/users-api'
import { listProfiles } from '../../profiles/api/profiles-api'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import { queryKeys } from '../../../lib/query/query-keys'
import { userGrantsKey } from '../user-grants'
import type { User } from '../types/user.types'
import type { PermissionProfile } from '../../profiles/types/profile.types'

vi.mock('../api/users-api', () => ({ convertUser: vi.fn() }))
vi.mock('../../profiles/api/profiles-api', () => ({ listProfiles: vi.fn() }))
vi.mock('../../establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(),
  getEstablishment: vi.fn(),
}))
// O Combobox real busca por rede; aqui só importa o id que ele devolve.
vi.mock('../../../components/common/Combobox', () => ({
  PICKER_PAGE_SIZE: 20,
  Combobox: ({ onChange }: { onChange: (v: string | null) => void }) => (
    <button type="button" onClick={() => onChange('est-lugano')}>
      escolher estabelecimento
    </button>
  ),
}))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))
// Sem tokens na sessão de teste todo 403 pareceria "fim de sessão"; o teste
// decide quando é.
vi.mock('../../../lib/api/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/api/api-client')>()),
  isSessionEndError: vi.fn(() => false),
}))

const profile = (id: string, kind: 'gav' | 'partner'): PermissionProfile => ({
  id,
  name: id.toUpperCase(),
  label: `Perfil ${id}`,
  description: '',
  kind,
  immutable: false,
  permissions: [],
})

// Formato real da API: manda `establishment: {id, name}` (ou null), nunca
// `establishmentId`; por isso o cast (o tipo ainda o declara obrigatório).
const account = (overrides: Partial<User> = {}) =>
  ({
    id: 'target-1',
    login: 'a@gav.com.br',
    name: 'Alvo',
    email: 'a@gav.com.br',
    roleId: 'r',
    role: 'FINANCEIRO',
    permissions: [],
    additionalPermissions: [],
    establishment: null,
    active: true,
    createdAt: '',
    updatedAt: '',
    version: 7,
    ...overrides,
  }) as User

const asCaller = (permissions: string[], id = 'admin-1') =>
  paganaUser({ id, permissions: permissions as never, pagana: false })

/** Abre o modal "para parceiro", escolhe estabelecimento e perfil e confirma. */
async function convertToPartner() {
  fireEvent.click(screen.getByRole('button', { name: 'Converter para usuário parceiro' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(within(dialog).getByText('escolher estabelecimento'))
  fireEvent.change(await within(dialog).findByRole('combobox'), { target: { value: 'par-op' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Converter' }))
}

const asPagana = () => paganaUser({ id: 'admin-1' })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(listProfiles).mockResolvedValue([
    profile('gav-fin', 'gav'),
    profile('par-op', 'partner'),
  ])
})

describe('ConvertUserButton (PP-378)', () => {
  it('fica oculto sem canManageMasterData', () => {
    renderWithProviders(<ConvertUserButton user={account()} />, {
      user: asCaller(['canManageUsers']),
    })
    expect(screen.queryByRole('button', { name: /Converter para/ })).toBeNull()
  })

  it('fica oculto na própria conta e numa conta Pagana', () => {
    const { unmount } = renderWithProviders(
      <ConvertUserButton user={account({ id: 'admin-1' })} />,
      { user: asCaller(['canManageMasterData']) },
    )
    expect(screen.queryByRole('button', { name: /Converter para/ })).toBeNull()
    unmount()
    renderWithProviders(<ConvertUserButton user={account({ pagana: true })} />, {
      user: asCaller(['canManageMasterData']),
    })
    expect(screen.queryByRole('button', { name: /Converter para/ })).toBeNull()
  })

  it('admin que não é Pagana não vê "Converter para usuário GAV" numa conta de parceiro', () => {
    renderWithProviders(
      <ConvertUserButton user={account({ establishment: { id: 'est-1', name: 'Lugano' } })} />,
      { user: asCaller(['canManageMasterData']) },
    )
    expect(screen.queryByRole('button', { name: /Converter para/ })).toBeNull()
  })

  it('conta GAV: oferece parceiro e envia estabelecimento e perfil JUNTOS', async () => {
    vi.mocked(convertUser).mockResolvedValueOnce(
      account({ establishment: { id: 'est-lugano', name: 'Lugano' } }),
    )
    renderWithProviders(<ConvertUserButton user={account()} />, {
      user: asCaller(['canManageMasterData']),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Converter para usuário parceiro' }))
    const dialog = await screen.findByRole('dialog', { name: 'Converter para usuário parceiro?' })
    const confirm = within(dialog).getByRole('button', { name: 'Converter' })
    expect(confirm).toBeDisabled()

    fireEvent.click(within(dialog).getByText('escolher estabelecimento'))
    // Só perfis de parceiro: o de GAV não é oferecido.
    const select = await within(dialog).findByRole('combobox')
    expect(within(select).queryByText('Perfil gav-fin')).toBeNull()
    fireEvent.change(select, { target: { value: 'par-op' } })
    expect(confirm).toBeEnabled()
    expect(within(dialog).getByText(/permissões adicionais, os vínculos/)).toBeInTheDocument()
    expect(within(dialog).getByText(/sessões do usuário são encerradas/)).toBeInTheDocument()
    expect(within(dialog).getByText(/não salvas no formulário/)).toBeInTheDocument()
    expect(within(dialog).getByRole('checkbox', { name: 'Permitir acesso ao app' })).toBeChecked()

    fireEvent.click(confirm)
    await waitFor(() =>
      expect(convertUser).toHaveBeenCalledWith('target-1', {
        establishmentId: 'est-lugano',
        roleId: 'par-op',
        appAccessEnabled: true,
        version: 7,
      }),
    )
    await waitFor(() => expect(notify.success).toHaveBeenCalled())
  })

  it('conta de parceiro: oferece GAV, manda establishmentId null e só perfis gav', async () => {
    vi.mocked(convertUser).mockResolvedValueOnce(account())
    renderWithProviders(
      <ConvertUserButton user={account({ establishment: { id: 'est-1', name: 'Lugano' } })} />,
      {
        user: asPagana(),
      },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Converter para usuário GAV' }))
    const dialog = await screen.findByRole('dialog', { name: 'Converter para usuário GAV?' })
    expect(within(dialog).queryByText('escolher estabelecimento')).toBeNull()
    const select = await within(dialog).findByRole('combobox')
    expect(within(select).queryByText('Perfil par-op')).toBeNull()
    fireEvent.change(select, { target: { value: 'gav-fin' } })
    expect(within(dialog).queryByRole('checkbox')).toBeNull()
    expect(within(dialog).getByText(/sem vínculos com empresas/)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Converter' }))
    await waitFor(() =>
      expect(convertUser).toHaveBeenCalledWith('target-1', {
        establishmentId: null,
        roleId: 'gav-fin',
        version: 7,
      }),
    )
  })

  it('perfil incompatível (400): mostra o texto do catálogo e não navega', async () => {
    vi.mocked(convertUser).mockRejectedValueOnce(
      new ApiError({
        op: 'user.convert',
        status: 400,
        responseBody: { code: 'PROFILE_KIND_MISMATCH', message: 'x' },
      }),
    )
    renderWithProviders(
      <ConvertUserButton user={account({ establishment: { id: 'est-1', name: 'Lugano' } })} />,
      {
        user: asPagana(),
      },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Converter para usuário GAV' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(await within(dialog).findByRole('combobox'), { target: { value: 'gav-fin' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Converter' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível converter o usuário',
        expect.stringMatching(/perfil/i),
      ),
    )
  })

  it.each([
    ['FORBIDDEN_ESTABLISHMENT', 403, /acesso a esse estabelecimento/],
    ['SHARED_ESTABLISHMENT_REQUIRES_SUPERADMIN', 403, /compartilhado/],
    ['UNCLASSIFIED_ESTABLISHMENT_REQUIRES_SUPERADMIN', 403, /não está ligado a nenhuma empresa/],
    ['CENTRAL_MOVE_REQUIRES_SUPERADMIN', 403, /superadmin Pagana converte/],
    ['ACCOUNT_SPANS_OUTSIDE_SCOPE', 403, /fora do seu escopo/],
    ['GAV_ONLY_FLAG_ON_PARTNER', 403, /exclusivas da GAV/],
    ['PERMISSION_PREREQUISITE_MISSING', 400, /dependem de outras/],
    [undefined, 400, /recusou os dados/],
  ])('recusa %s (%i): texto próprio, sem mandar tentar de novo', async (code, status, text) => {
    vi.mocked(convertUser).mockRejectedValueOnce(
      new ApiError({
        op: 'user.convert',
        status,
        responseBody: code ? { code, message: 'x' } : { message: 'x' },
      }),
    )
    renderWithProviders(<ConvertUserButton user={account()} />, {
      user: asCaller(['canManageMasterData']),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Converter para usuário parceiro' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByText('escolher estabelecimento'))
    fireEvent.change(await within(dialog).findByRole('combobox'), { target: { value: 'par-op' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Converter' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível converter o usuário',
        expect.stringMatching(text),
      ),
    )
    expect(vi.mocked(notify.error).mock.calls[0][1]).not.toMatch(/tente/i)
  })

  it('sucesso: grava a conta nova no cache e invalida listas, vínculos, cidades e concessões', async () => {
    const converted = account({ establishment: { id: 'est-lugano', name: 'Lugano' } })
    vi.mocked(convertUser).mockResolvedValueOnce(converted)
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.users.detail('target-1'), account())
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderWithProviders(<ConvertUserButton user={account()} />, {
      user: asCaller(['canManageMasterData']),
      queryClient,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Converter para usuário parceiro' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByText('escolher estabelecimento'))
    fireEvent.change(await within(dialog).findByRole('combobox'), { target: { value: 'par-op' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Converter' }))
    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.users.detail('target-1'))).toEqual(converted),
    )
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey)
    expect(keys).toContainEqual(userGrantsKey('target-1'))
    expect(keys).toContainEqual(queryKeys.users.lists())
    expect(keys).toContainEqual(['users', 'target-1', 'memberships'])
    expect(keys).toContainEqual(['users', 'target-1', 'cities'])
  })

  it('SAME_KIND: relê o detalhe e as listas, fecha o modal e avisa', async () => {
    vi.mocked(convertUser).mockRejectedValueOnce(
      new ApiError({
        op: 'user.convert',
        status: 409,
        responseBody: { code: 'USER_CONVERSION_SAME_KIND', message: 'x' },
      }),
    )
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderWithProviders(<ConvertUserButton user={account()} />, {
      user: asCaller(['canManageMasterData']),
      queryClient,
    })
    await convertToPartner()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey)
    expect(keys).toContainEqual(queryKeys.users.detail('target-1'))
    expect(keys).toContainEqual(queryKeys.users.lists())
    const message = vi.mocked(notify.error).mock.calls[0][1] as string
    expect(message).toMatch(/já é do tipo escolhido/)
    expect(message).not.toMatch(/estabelecimento/i)
  })

  it('PROFILE_ARCHIVED: relê a lista de perfis', async () => {
    vi.mocked(convertUser).mockRejectedValueOnce(
      new ApiError({
        op: 'user.convert',
        status: 409,
        responseBody: { code: 'PROFILE_ARCHIVED', message: 'x' },
      }),
    )
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderWithProviders(<ConvertUserButton user={account()} />, {
      user: asCaller(['canManageMasterData']),
      queryClient,
    })
    await convertToPartner()
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toContainEqual(
      queryKeys.profiles.list(),
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('desmarcar "Permitir acesso ao app" envia appAccessEnabled false (só para parceiro)', async () => {
    vi.mocked(convertUser).mockResolvedValueOnce(account())
    renderWithProviders(<ConvertUserButton user={account()} />, {
      user: asCaller(['canManageMasterData']),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Converter para usuário parceiro' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Permitir acesso ao app' }))
    fireEvent.click(within(dialog).getByText('escolher estabelecimento'))
    fireEvent.change(await within(dialog).findByRole('combobox'), { target: { value: 'par-op' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Converter' }))
    await waitFor(() =>
      expect(convertUser).toHaveBeenCalledWith('target-1', {
        establishmentId: 'est-lugano',
        roleId: 'par-op',
        appAccessEnabled: false,
        version: 7,
      }),
    )
  })

  it('a11y: gatilho anuncia o diálogo e o modal indica o carregamento dos perfis', async () => {
    vi.mocked(listProfiles).mockReturnValueOnce(new Promise(() => {}))
    renderWithProviders(<ConvertUserButton user={account()} />, {
      user: asCaller(['canManageMasterData']),
    })
    const trigger = screen.getByRole('button', { name: 'Converter para usuário parceiro' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
    fireEvent.click(trigger)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Carregando perfis...')).toBeInTheDocument()
  })

  it('fim de sessão: não mostra toast de erro', async () => {
    const { isSessionEndError } = await import('../../../lib/api/api-client')
    vi.mocked(isSessionEndError).mockReturnValueOnce(true)
    vi.mocked(convertUser).mockRejectedValueOnce(
      new ApiError({ op: 'user.convert', status: 401, responseBody: { message: 'x' } }),
    )
    renderWithProviders(<ConvertUserButton user={account()} />, {
      user: asCaller(['canManageMasterData']),
    })
    await convertToPartner()
    await waitFor(() => expect(convertUser).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('conflito de versão: relê o detalhe e mostra o texto do conflito', async () => {
    vi.mocked(convertUser).mockRejectedValueOnce(
      new ApiError({
        op: 'user.convert',
        status: 409,
        responseBody: { code: 'USER_VERSION_CONFLICT', message: 'x' },
      }),
    )
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderWithProviders(<ConvertUserButton user={account()} />, {
      user: asCaller(['canManageMasterData']),
      queryClient,
    })
    await convertToPartner()
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível converter o usuário',
        expect.stringMatching(/alterado por outra pessoa/),
      ),
    )
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toContainEqual(
      queryKeys.users.detail('target-1'),
    )
  })
})
