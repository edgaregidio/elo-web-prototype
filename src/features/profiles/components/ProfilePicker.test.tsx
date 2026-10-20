import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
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
  render(
    <ProfilePicker
      profiles={profiles}
      kind="gav"
      value="g1"
      onChange={onChange}
      isPagana={false}
      {...props}
    />,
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
    expect(screen.getByText('Aplicativo')).toBeInTheDocument()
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
})
