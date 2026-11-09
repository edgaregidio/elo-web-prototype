import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PartnerNav } from './PartnerNav'
import { canUseRequirement } from '../../auth/permissions/permission-requirement'
import { PERMISSION_FLAGS, type PermissionFlag } from '../../auth/permissions/permissions.catalog'

import type { RemotePermissionDefinition } from '../../auth/permissions/permission-requirement'

const CATALOG = new Map(
  PERMISSION_FLAGS.map((name) => [
    name,
    { name, scope: 'partner', channel: 'web', exposesMonetaryTotals: false, description: '' },
  ]),
) as unknown as Map<PermissionFlag, RemotePermissionDefinition>

const state = vi.hoisted(() => ({ flags: [] as string[] }))

vi.mock('../../auth/hooks/use-permission', () => ({
  usePermission: () => ({
    can: (requirement: Parameters<typeof canUseRequirement>[0]) =>
      canUseRequirement(requirement, { permissions: state.flags }, CATALOG),
  }),
}))

const ADMIN: PermissionFlag[] = [
  'canReadQrCodeAndCode',
  'canViewMonthlyHistory',
  'canViewPartnerStatementPage',
  'canValidateVouchers',
  'canManageUsers',
  'canRegisterManualException',
  'canAttachFilesToGav',
  'canGenerateCorporateGifts',
  'canIssueVouchers',
]
const OPERATOR: PermissionFlag[] = [
  'canValidateVouchers',
  'canReadQrCodeAndCode',
  'canRegisterManualException',
]

function renderNav(path = '/parceiro') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PartnerNav
        isOpen={false}
        isRetracted={false}
        toggleMobile={vi.fn()}
        toggleRetract={vi.fn()}
      />
    </MemoryRouter>,
  )
}

function labels() {
  return screen.getAllByRole('link').map((link) => link.textContent)
}

describe('PartnerNav (PP-535)', () => {
  beforeEach(() => {
    state.flags = []
  })

  it('administrador (9 flags) vê todos os itens', () => {
    state.flags = ADMIN
    renderNav()
    expect(labels()).toEqual([
      'Início',
      'Validar voucher',
      'Validar em lote',
      'Consultar voucher',
      'Validados hoje',
      'Extratos',
      'Equipe',
      'Notificações',
      'Meu painel',
    ])
  })

  it('operador (3 flags) vê só validar, consultar e hoje', () => {
    state.flags = OPERATOR
    renderNav()
    expect(labels()).toEqual([
      'Início',
      'Validar voucher',
      'Validar em lote',
      'Consultar voucher',
      'Validados hoje',
      'Notificações',
      'Meu painel',
    ])
    expect(screen.queryByRole('link', { name: 'Extratos' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Equipe' })).not.toBeInTheDocument()
  })

  it('validar exige o par: só canValidateVouchers esconde validar, sem esconder o resto', () => {
    state.flags = ['canValidateVouchers']
    renderNav()
    expect(labels()).toEqual(['Início', 'Notificações', 'Meu painel'])
  })

  it('sem nenhuma flag sobra só o Início, e só o item da rota atual é marcado', () => {
    state.flags = ['canReadQrCodeAndCode', 'canValidateVouchers']
    renderNav('/parceiro/validar/lote')
    const current = screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current'))
    expect(current.map((l) => l.textContent)).toEqual(['Validar em lote'])
  })

  it('"Meu painel" (PP-748) vale para qualquer conta, aponta para /meu-painel e fica ativo lá', () => {
    state.flags = []
    renderNav('/meu-painel/dados')
    const link = screen.getByRole('link', { name: 'Meu painel' })
    expect(link).toHaveAttribute('href', '/meu-painel')
    expect(link).toHaveAttribute('aria-current', 'page')
  })

  it('"Notificações" (PP-626) vale para qualquer sessão de estabelecimento, sem flag, e fica ativo lá', () => {
    state.flags = []
    renderNav('/notificacoes')
    const link = screen.getByRole('link', { name: 'Notificações' })
    expect(link).toHaveAttribute('href', '/notificacoes')
    expect(link).toHaveAttribute('aria-current', 'page')
  })
})
