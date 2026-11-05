import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders'
import {
  API_PERMISSION_CATALOG,
  API_PERMISSION_CATEGORIES,
} from '../../../test/permission-catalog.fixture'
import type { PermissionProfile } from '../types/profile.types'
import { ProfilePicker } from './ProfilePicker'

const profiles: PermissionProfile[] = [
  {
    id: 'g1',
    name: 'GAV_OPERACIONAL',
    label: 'GAV Operacional',
    description: 'Opera',
    kind: 'gav',
    immutable: false,
    permissions: ['canValidateVouchers', 'canViewAudit'],
  },
  {
    id: 'g2',
    name: 'GAV_FINANCEIRO',
    label: 'GAV Financeiro',
    description: 'Financeiro',
    kind: 'gav',
    immutable: false,
    permissions: ['canViewAudit', 'canIssueVouchers'],
  },
  {
    id: 'g3',
    name: 'GAV_EMPRESAS',
    label: 'GAV Empresas',
    description: 'Empresas',
    kind: 'gav',
    immutable: false,
    permissions: ['canManageCompanyMembers'],
    restricted: true,
  },
  {
    id: 'p1',
    name: 'PARTNER_OPERATOR',
    label: 'Operador do Parceiro',
    description: 'Parceiro',
    kind: 'partner',
    immutable: true,
    permissions: ['canValidateVouchers'],
  },
]

function setup(props: Partial<React.ComponentProps<typeof ProfilePicker>> = {}) {
  const onChange = vi.fn()
  renderWithProviders(
    <ProfilePicker
      profiles={profiles}
      kind="gav"
      value="g1"
      onChange={onChange}
      isPagana={false}
      {...props}
    />,
    // O catálogo e as categorias como a API os serve (PP-472).
    { permissionsCatalog: API_PERMISSION_CATALOG, permissionCategories: API_PERMISSION_CATEGORIES },
  )
  return { onChange }
}

describe('ProfilePicker', () => {
  it('só oferece perfis do tipo pedido', () => {
    setup()
    const select = screen.getByRole('combobox', { name: 'Perfil' })
    const labels = Array.from(select.querySelectorAll('option')).map((o) => o.textContent)
    expect(labels.some((l) => l?.includes('GAV Operacional'))).toBe(true)
    expect(labels.some((l) => l?.includes('Operador do Parceiro'))).toBe(false)
  })

  it('mostra as permissões do perfil escolhido, com o canal', () => {
    setup()
    expect(screen.getByText('Validar vouchers')).toBeInTheDocument()
    expect(screen.getByText('Ver trilha de auditoria')).toBeInTheDocument()
    expect(screen.queryByText('Emitir vouchers')).not.toBeInTheDocument()
    // PP-545: validar passou a valer também no portal web (channel both).
    expect(screen.getByText('Aplicativo e portal web')).toBeInTheDocument()
  })

  it('PP-473: agrupa as permissões do perfil pelas categorias, na ordem da API', () => {
    setup()
    const groups = screen.getAllByTestId('permission-group')
    // canValidateVouchers → validation.consume; canViewAudit → audit.view.
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Validação',
      'Auditoria',
    ])
  })

  it('showPermissions={false} esconde a lista', () => {
    setup({ showPermissions: false })
    expect(screen.queryByText('Validar vouchers')).not.toBeInTheDocument()
  })

  it('perfil restrito fica desabilitado, com o motivo, para quem não é Pagana', () => {
    setup()
    const option = screen.getByRole('option', { name: /GAV Empresas/ })
    expect(option).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Perfil' })).toHaveAccessibleDescription(
      /Só a Pagana pode atribuir/,
    )
  })

  it('perfil restrito fica habilitado para Pagana', () => {
    setup({ isPagana: true })
    expect(screen.getByRole('option', { name: /GAV Empresas/ })).toBeEnabled()
    expect(screen.queryByText(/Só a Pagana pode atribuir/)).not.toBeInTheDocument()
  })

  it('chama onChange com o id escolhido', () => {
    const { onChange } = setup()
    fireEvent.change(screen.getByRole('combobox', { name: 'Perfil' }), { target: { value: 'g2' } })
    expect(onChange).toHaveBeenCalledWith('g2')
  })

  it('com currentRoleId diferente, mostra o que entra, o que sai e o aviso de sessões', () => {
    setup({ value: 'g2', currentRoleId: 'g1' })
    expect(screen.getByText('Entra')).toBeInTheDocument()
    expect(screen.getByText('Sai')).toBeInTheDocument()
    expect(screen.getByTestId('profile-diff-added')).toHaveTextContent('Emitir vouchers')
    expect(screen.getByTestId('profile-diff-removed')).toHaveTextContent('Validar vouchers')
    expect(
      screen.getByText('As sessões deste usuário serão encerradas ao salvar.'),
    ).toBeInTheDocument()
  })

  it('sem diferença de perfil, não mostra o aviso nem o diff', () => {
    setup({ value: 'g1', currentRoleId: 'g1' })
    expect(screen.queryByText(/sessões deste usuário/)).not.toBeInTheDocument()
    expect(screen.queryByText('Entra')).not.toBeInTheDocument()
  })

  it('disabled trava o select', () => {
    setup({ disabled: true })
    expect(screen.getByRole('combobox', { name: 'Perfil' })).toBeDisabled()
  })

  describe('perfis sem `permissions` (a API não as mostra a este usuário)', () => {
    const hidden = profiles.map(({ permissions: _omit, ...rest }) => rest as PermissionProfile)

    it('sem lista de vazio, sem diff e com o aviso de sessões', () => {
      setup({ profiles: hidden, value: 'g2', currentRoleId: 'g1' })
      expect(screen.queryByText('Este perfil não tem permissões.')).not.toBeInTheDocument()
      expect(
        screen.getByText('As permissões deste perfil não estão visíveis para o seu usuário.'),
      ).toBeInTheDocument()
      expect(screen.queryByTestId('profile-diff-added')).not.toBeInTheDocument()
      expect(screen.queryByTestId('profile-diff-removed')).not.toBeInTheDocument()
      expect(screen.queryByText('Entra')).not.toBeInTheDocument()
      expect(
        screen.getByText('As sessões deste usuário serão encerradas ao salvar.'),
      ).toBeInTheDocument()
    })

    it('perfil com lista vazia conhecida continua dizendo que não tem permissões', () => {
      setup({ profiles: [{ ...profiles[0], permissions: [] }] })
      expect(screen.getByText('Este perfil não tem permissões.')).toBeInTheDocument()
    })
  })

  describe('perfil atual arquivado (PP-504)', () => {
    const archived = { id: 'old-1', label: 'Perfil Antigo' }

    it('mostra o nome vindo do usuário como opção selecionada e somente leitura', () => {
      setup({ value: 'old-1', currentRoleId: 'old-1', currentProfile: archived })
      const select = screen.getByRole('combobox', { name: 'Perfil' })
      expect(select).toHaveValue('old-1')
      const option = screen.getByRole('option', { name: 'Perfil Antigo (arquivado)' })
      expect(option).toBeDisabled()
      expect(screen.queryByRole('option', { name: 'Selecione um perfil' })).not.toBeInTheDocument()
    })

    it('explica que o perfil arquivado não pode ser dado a outros usuários', () => {
      setup({ value: 'old-1', currentRoleId: 'old-1', currentProfile: archived })
      expect(screen.getByText(/está arquivado/)).toBeInTheDocument()
    })

    it('trocar para outro perfil continua possível e mostra o aviso de sessões', () => {
      const { onChange } = setup({
        value: 'old-1',
        currentRoleId: 'old-1',
        currentProfile: archived,
      })
      fireEvent.change(screen.getByRole('combobox', { name: 'Perfil' }), {
        target: { value: 'g2' },
      })
      expect(onChange).toHaveBeenCalledWith('g2')
    })

    it('não duplica a opção quando o perfil atual está na lista', () => {
      setup({
        value: 'g1',
        currentRoleId: 'g1',
        currentProfile: { id: 'g1', label: 'GAV Operacional' },
      })
      expect(screen.getAllByRole('option', { name: /GAV Operacional/ })).toHaveLength(1)
    })
  })

  it('perfil atual de OUTRO tipo de conta (antes do PP-360): diz isso, não "arquivado"', () => {
    setup({
      kind: 'partner',
      value: 'g1',
      currentRoleId: 'g1',
      currentProfile: { id: 'g1', label: 'GAV Operacional' },
    })
    const option = screen.getByRole('option', { name: 'GAV Operacional (outro tipo de conta)' })
    expect(option).toBeDisabled()
    expect(
      screen.getByText(/outro tipo de conta \(atribuído antes da regra de tipos\)/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/está arquivado/)).toBeNull()
  })
})
