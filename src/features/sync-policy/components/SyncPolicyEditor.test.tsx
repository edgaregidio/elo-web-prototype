import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { httpError } from '../../../lib/errors/factory'
import { webErrorPresenter } from '../../../lib/errors/errorPresenter'
import { queryClient as appQueryClient } from '../../../lib/query/query-client'
import { notify } from '../../../components/@core/CustomToast'
import type { BusinessUnit, Company } from '../../companies/types/company.types'
import { writeCompanySyncPolicy, writeUnitSyncPolicy } from '../api/sync-policy-api'
import { SyncPolicyEditor } from './SyncPolicyEditor'

vi.mock('../api/sync-policy-api', () => ({
  writeCompanySyncPolicy: vi.fn(),
  writeUnitSyncPolicy: vi.fn(),
  getSyncPolicyStatus: vi.fn(),
}))

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const NOW = new Date('2026-10-08T15:00:00Z')

const company = (over: Partial<Company> = {}): Company => ({
  id: 'c-1',
  name: 'PORTO ALTO RESORT',
  acronym: null,
  document: null,
  tseId: '7',
  policy: { status: 'INACTIVE', syncVouchers: false, sendIssuedEmail: false, syncFrom: null },
  policyRow: null,
  scopeEntry: { included: false, wholeCompany: false, syncFrom: null },
  createdAt: '',
  updatedAt: '',
  ...over,
})

const ACTIVE_ROW = {
  status: 'ACTIVE',
  syncVouchers: true,
  sendIssuedEmail: false,
  syncFrom: '2026-05-29T03:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
}

const unit = (over: Partial<BusinessUnit> = {}): BusinessUnit => ({
  id: 'u-1',
  name: 'Sala Centro',
  companyId: 'c-1',
  address: null,
  cityText: null,
  cityId: null,
  city: null,
  active: true,
  activatable: true,
  tseId: '152',
  policy: {
    status: 'ACTIVE',
    syncVouchers: true,
    sendIssuedEmail: false,
    syncFrom: ACTIVE_ROW.syncFrom,
  },
  policyRow: null,
  scopeEntry: { included: true, syncFrom: ACTIVE_ROW.syncFrom, syncFromInherited: true },
  createdAt: '',
  updatedAt: '',
  ...over,
})

const user = () => paganaUser({ permissions: ['canConfigureCompanySync'] })

describe('SyncPolicyEditor (PP-345)', () => {
  afterEach(() => vi.resetAllMocks())

  it('empresa ATIVA com vouchers e sem data é barrada antes do envio', async () => {
    const ue = userEvent.setup()
    renderWithProviders(
      <SyncPolicyEditor target={{ kind: 'company', company: company() }} now={NOW} />,
      { user: user() },
    )
    await ue.selectOptions(screen.getByRole('combobox'), 'ACTIVE')
    await ue.click(screen.getByRole('checkbox', { name: 'Sincronizar vouchers' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Informe a data de início')
    expect(screen.getByRole('button', { name: 'Revisar alterações' })).toBeDisabled()
    expect(writeCompanySyncPolicy).not.toHaveBeenCalled()
  })

  it('mostra o diff antes de confirmar, e só confirma → PUT', async () => {
    vi.mocked(writeCompanySyncPolicy).mockResolvedValue({ version: 13 })
    const ue = userEvent.setup()
    renderWithProviders(
      <SyncPolicyEditor
        target={{ kind: 'company', company: company({ policyRow: ACTIVE_ROW }) }}
        now={NOW}
      />,
      { user: user() },
    )
    await ue.selectOptions(screen.getByRole('combobox'), 'PAUSED')
    await ue.click(screen.getByRole('button', { name: 'Revisar alterações' }))

    const review = screen.getByRole('region', { name: 'Revisão das alterações' })
    expect(review).toHaveTextContent('Situação: Ativa → Pausada')
    expect(within(review).queryByText(/Sincronizar vouchers/)).not.toBeInTheDocument()
    expect(writeCompanySyncPolicy).not.toHaveBeenCalled()

    await ue.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))
    await waitFor(() =>
      expect(writeCompanySyncPolicy).toHaveBeenCalledWith('c-1', {
        status: 'PAUSED',
        syncVouchers: true,
        sendIssuedEmail: false,
        syncFrom: '2026-05-29T03:00:00.000Z',
      }),
    )
  })

  it('erro da API aparece NO formulário, sem toast global (skipGlobalErrorToast)', async () => {
    const present = vi.spyOn(webErrorPresenter, 'present')
    vi.mocked(writeUnitSyncPolicy).mockRejectedValue(
      httpError('syncPolicy.writeUnit', 409, {
        technicalMessage: 'Business unit is not active',
        code: 'UNIT_NOT_ACTIVATABLE',
      }),
    )
    const ue = userEvent.setup()
    renderWithProviders(
      <SyncPolicyEditor
        target={{
          kind: 'unit',
          unit: unit(),
          company: company({
            policyRow: ACTIVE_ROW,
            scopeEntry: { included: true, wholeCompany: true, syncFrom: ACTIVE_ROW.syncFrom },
          }),
        }}
        now={NOW}
      />,
      // O QueryClient da aplicação: é ele que tem o toast global de mutation.
      { user: user(), queryClient: appQueryClient },
    )
    await ue.selectOptions(screen.getByRole('combobox'), 'ACTIVE')
    await ue.click(screen.getByRole('checkbox', { name: 'Sincronizar vouchers' }))
    await ue.click(screen.getByRole('button', { name: 'Revisar alterações' }))
    await ue.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta unidade não está ativa no TSE e não pode sincronizar',
    )
    expect(screen.getByRole('alert')).not.toHaveTextContent('Business unit')
    expect(present).not.toHaveBeenCalled()
    expect(notify.error).not.toHaveBeenCalled()
    // A unidade herdando: a chave `syncFrom` não vai no corpo.
    expect(Object.keys(vi.mocked(writeUnitSyncPolicy).mock.calls[0][1])).not.toContain('syncFrom')
  })

  it('422 também fica no formulário, com texto seguro', async () => {
    vi.mocked(writeCompanySyncPolicy).mockRejectedValue(
      httpError('syncPolicy.writeCompany', 422, { technicalMessage: 'sync policy: company x' }),
    )
    const ue = userEvent.setup()
    renderWithProviders(
      <SyncPolicyEditor
        target={{ kind: 'company', company: company({ policyRow: ACTIVE_ROW }) }}
        now={NOW}
      />,
      { user: user() },
    )
    await ue.click(screen.getByRole('checkbox', { name: 'Enviar e-mail na emissão' }))
    await ue.click(screen.getByRole('button', { name: 'Revisar alterações' }))
    await ue.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Essa política não pode ser gravada assim')
    expect(alert).not.toHaveTextContent('sync policy')
  })

  it('unidade ativada sob empresa que não sincroniza é barrada antes do envio', async () => {
    const ue = userEvent.setup()
    renderWithProviders(
      <SyncPolicyEditor
        target={{
          kind: 'unit',
          unit: unit({ scopeEntry: { included: false, syncFrom: null, syncFromInherited: false } }),
          company: company(),
        }}
        now={NOW}
      />,
      { user: user() },
    )
    await ue.selectOptions(screen.getByRole('combobox'), 'ACTIVE')
    await ue.click(screen.getByRole('checkbox', { name: 'Sincronizar vouchers' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'A empresa desta unidade precisa sincronizar antes',
    )
  })

  it('unidade mostra a herança: linha gravada × o que vale', () => {
    renderWithProviders(
      <SyncPolicyEditor
        target={{
          kind: 'unit',
          unit: unit({
            policyRow: { ...ACTIVE_ROW, sendIssuedEmail: true, syncFrom: null },
            policy: {
              status: 'PAUSED',
              syncVouchers: false,
              sendIssuedEmail: false,
              syncFrom: null,
            },
            scopeEntry: { included: false, syncFrom: null, syncFromInherited: false },
          }),
          company: company({ policyRow: { ...ACTIVE_ROW, status: 'PAUSED' } }),
        }}
        now={NOW}
      />,
      { user: user() },
    )
    const note = screen.getByRole('note', { name: 'Herança da política' })
    expect(note).toHaveTextContent(
      'A linha gravada não se aplica enquanto a empresa não sincroniza',
    )
    expect(note).toHaveTextContent('Gravado: Ativa · vouchers sim · e-mail sim')
    expect(note).toHaveTextContent('Vale: Pausada · vouchers não · e-mail não')
  })

  it('somente leitura: valores em lista, sem campos nem botões', () => {
    renderWithProviders(
      <SyncPolicyEditor
        target={{ kind: 'company', company: company({ policyRow: ACTIVE_ROW }) }}
        readOnly
        readOnlyReason="requer canConfigureCompanySync"
        now={NOW}
      />,
      { user: user() },
    )
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText('29/05/2026')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(
      'Somente leitura: requer canConfigureCompanySync',
    )
  })
})
