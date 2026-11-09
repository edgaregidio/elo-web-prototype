import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'
import { GrantRequestForm } from './GrantRequestForm'
import {
  createTestQueryClient,
  renderWithProviders,
  paganaUser,
} from '../../../test/renderWithProviders'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import { createGrantRequest } from '../api/grant-requests-api'
import {
  API_PERMISSION_CATALOG,
  API_PERMISSION_CATEGORIES,
} from '../../../test/permission-catalog.fixture'

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

vi.mock('../api/grant-requests-api', () => ({
  createGrantRequest: vi.fn(() => Promise.resolve({})),
}))

const future = () => {
  const date = new Date(Date.now() + 7 * 24 * 3600 * 1000)
  return date.toISOString().slice(0, 16)
}

describe('GrantRequestForm', () => {
  it('só habilita o envio com permissão, validade futura e justificativa', async () => {
    renderWithProviders(
      <GrantRequestForm userId="u1" flags={['canReviewStatements', 'canViewAudit']} />,
      { user: paganaUser() },
    )
    const submit = screen.getByRole('button', { name: /Enviar solicitação/ })
    expect(submit).toBeDisabled()

    await userEvent.click(screen.getByRole('checkbox', { name: /Revisar extratos/ }))
    await userEvent.type(screen.getByLabelText('Justificativa do pedido'), 'Férias do time')
    await userEvent.type(screen.getByLabelText('Validade do pedido'), '2000-01-01T10:00')
    expect(submit).toBeDisabled()
    expect(screen.getByText('Escolha uma data futura.')).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('Validade do pedido'))
    await userEvent.type(screen.getByLabelText('Validade do pedido'), future())
    expect(submit).toBeEnabled()

    await userEvent.click(submit)
    await waitFor(() =>
      expect(createGrantRequest).toHaveBeenCalledWith('u1', {
        permissions: ['canReviewStatements'],
        expiresAt: new Date(future()).toISOString(),
        justification: 'Férias do time',
      }),
    )
  })

  it('não oferece o que o perfil atual do usuário já dá', () => {
    renderWithProviders(
      <GrantRequestForm
        userId="u1"
        flags={['canReviewStatements', 'canViewAudit']}
        profileFlags={['canViewAudit']}
      />,
      { user: paganaUser() },
    )
    expect(screen.getByRole('checkbox', { name: /Revisar extratos/ })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Ver trilha de auditoria/ })).toBeNull()
  })

  it('uma marcada que o perfil passou a dar some da tela e não vai no envio', async () => {
    // O perfil é relido no meio do preenchimento e passa a dar a auditoria.
    function Harness() {
      const [profileFlags, setProfileFlags] = useState<PermissionFlag[]>([])
      return (
        <>
          <button type="button" onClick={() => setProfileFlags(['canViewAudit'])}>
            reler perfil
          </button>
          <GrantRequestForm
            userId="u1"
            flags={['canReviewStatements', 'canViewAudit']}
            profileFlags={profileFlags}
          />
        </>
      )
    }
    renderWithProviders(<Harness />, { user: paganaUser() })
    await userEvent.click(screen.getByRole('checkbox', { name: /Revisar extratos/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver trilha de auditoria/ }))
    await userEvent.type(screen.getByLabelText('Justificativa do pedido'), 'Férias do time')
    await userEvent.type(screen.getByLabelText('Validade do pedido'), future())
    await userEvent.click(screen.getByRole('button', { name: 'reler perfil' }))
    expect(screen.queryByRole('checkbox', { name: /Ver trilha de auditoria/ })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /Enviar solicitação/ }))
    await waitFor(() => expect(createGrantRequest).toHaveBeenCalled())
    expect(vi.mocked(createGrantRequest).mock.calls.at(-1)?.[1].permissions).toEqual([
      'canReviewStatements',
    ])
  })

  it('o pré-requisito que o perfil não dá vai junto no pedido, marcado e travado', async () => {
    renderWithProviders(
      <GrantRequestForm userId="u1" flags={['canReviewStatements', 'canViewAudit']} />,
      {
        user: paganaUser(),
        permissionsCatalog: [
          {
            name: 'canReviewStatements',
            scope: 'gav',
            channel: 'web',
            exposesMonetaryTotals: false,
            description: '',
            requires: ['canViewAudit'],
          },
          {
            name: 'canViewAudit',
            scope: 'gav',
            channel: 'web',
            exposesMonetaryTotals: false,
            description: '',
          },
        ],
      },
    )
    await userEvent.click(screen.getByRole('checkbox', { name: /Revisar extratos/ }))
    const prerequisite = screen.getByRole('checkbox', { name: /Ver trilha de auditoria/ })
    expect(prerequisite).toBeChecked()
    expect(prerequisite).toBeDisabled()
    expect(screen.getByText(/Exigida por/)).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Justificativa do pedido'), 'Férias do time')
    await userEvent.type(screen.getByLabelText('Validade do pedido'), future())
    await userEvent.click(screen.getByRole('button', { name: /Enviar solicitação/ }))
    await waitFor(() => expect(createGrantRequest).toHaveBeenCalled())
    expect(vi.mocked(createGrantRequest).mock.calls.at(-1)?.[1].permissions).toEqual([
      'canReviewStatements',
      'canViewAudit',
    ])
  })

  it('409 PERMISSION_COVERED_BY_PROFILE: nomeia a permissão coberta e relê a conta', async () => {
    vi.mocked(createGrantRequest).mockRejectedValueOnce(
      new ApiError({
        status: 409,
        message: 'covered',
        code: 'PERMISSION_COVERED_BY_PROFILE',
        responseBody: { code: 'PERMISSION_COVERED_BY_PROFILE', permissions: ['canViewAudit'] },
      }),
    )
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderWithProviders(
      <GrantRequestForm userId="u1" flags={['canReviewStatements', 'canViewAudit']} />,
      { user: paganaUser(), queryClient },
    )
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver trilha de auditoria/ }))
    await userEvent.type(screen.getByLabelText('Justificativa do pedido'), 'Férias do time')
    await userEvent.type(screen.getByLabelText('Validade do pedido'), future())
    await userEvent.click(screen.getByRole('button', { name: /Enviar solicitação/ }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível enviar a solicitação',
        expect.stringContaining('Ver trilha de auditoria'),
      ),
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['users', 'detail', 'u1'] })
  })
})

describe('GrantRequestForm — catálogo v2 (PP-473)', () => {
  it('agrupa as permissões pedidas pelas categorias da API', async () => {
    renderWithProviders(
      <GrantRequestForm
        userId="u1"
        flags={['canViewAudit', 'canReviewStatements', 'canIssueVouchers']}
      />,
      {
        user: paganaUser(),
        permissionsCatalog: API_PERMISSION_CATALOG,
        permissionCategories: API_PERMISSION_CATEGORIES,
      },
    )
    const groups = await screen.findAllByTestId('permission-group')
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Vouchers',
      'Extratos',
      'Auditoria',
    ])
  })

  it('canCancelVouchers pode ser pedida, no grupo Vouchers', async () => {
    renderWithProviders(<GrantRequestForm userId="u1" flags={['canCancelVouchers']} />, {
      user: paganaUser(),
      permissionsCatalog: API_PERMISSION_CATALOG,
      permissionCategories: API_PERMISSION_CATEGORIES,
    })
    const groups = await screen.findAllByTestId('permission-group')
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual(['Vouchers'])
    expect(within(groups[0]).getByRole('checkbox', { name: /Cancelar vouchers/ })).toBeEnabled()
  })

  it('sem categorias, a lista abre sem cabeçalhos', async () => {
    renderWithProviders(<GrantRequestForm userId="u1" flags={['canViewAudit']} />, {
      user: paganaUser(),
      permissionsCatalog: API_PERMISSION_CATALOG,
    })
    expect(
      await screen.findByRole('checkbox', { name: /Ver trilha de auditoria/ }),
    ).toBeInTheDocument()
    expect(screen.queryAllByTestId('permission-group')).toHaveLength(0)
  })
})
