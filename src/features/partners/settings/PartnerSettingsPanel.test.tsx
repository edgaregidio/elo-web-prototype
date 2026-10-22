import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createTestQueryClient,
  paganaUser,
  renderWithProviders,
  withCapabilities,
} from '../../../test/renderWithProviders'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import { queryKeys } from '../../../lib/query/query-keys'
import type { User } from '../../auth/types/auth.types'
import type { Establishment } from '../../establishments/types/establishment.types'
import {
  deactivateEstablishment,
  setEstablishmentCompanies,
  updateEstablishment,
} from '../../establishments/api/establishments-api'
import { listCompanies } from '../../companies/api/companies-api'
import type { Company } from '../../companies/types/company.types'
import { PartnerSettingsPanel } from './PartnerSettingsPanel'

const establishment: Establishment = {
  id: 'establishment-1',
  name: 'LUGANO',
  document: '12.345.678/0001-00',
  city: 'Gramado - RS',
  segment: 'RESTAURANT',
  active: true,
  invoicePaymentTermDays: 30,
  companies: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

function company(overrides: Partial<Company> = {}): Company {
  return {
    id: 'company-aurora',
    name: 'SPE Aurora',
    acronym: 'AURORA',
    document: '11.222.333/0001-44',
    tseId: null,
    policy: { status: 'ACTIVE', syncVouchers: true, sendIssuedEmail: true, syncFrom: null },
    policyRow: null,
    scopeEntry: { included: false, wholeCompany: false, syncFrom: null },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

vi.mock('../../establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(),
  updateEstablishment: vi.fn(),
  deactivateEstablishment: vi.fn(),
  setEstablishmentCompanies: vi.fn(),
}))

vi.mock('../../companies/api/companies-api', () => ({
  listCompanies: vi.fn(),
}))

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const TERM_ERROR = 'Informe um número inteiro entre 0 e 365, ou deixe em branco para "sem prazo".'

function renderPanel({
  user = paganaUser({
    permissions: ['canManageMasterData'],
    capabilities: withCapabilities('establishmentWrites'),
  }),
  onStatusChanged = vi.fn(),
  value = establishment,
  queryClient,
}: {
  user?: User
  onStatusChanged?: (nextActive: boolean) => void
  value?: Establishment
  queryClient?: ReturnType<typeof createTestQueryClient>
} = {}) {
  renderWithProviders(
    <PartnerSettingsPanel establishment={value} onStatusChanged={onStatusChanged} />,
    { user, queryClient },
  )
  return { onStatusChanged }
}

function termInput() {
  return screen.getByPlaceholderText('Ex: 30')
}

describe('PartnerSettingsPanel', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.mocked(updateEstablishment).mockReset()
    vi.mocked(deactivateEstablishment).mockReset()
    vi.mocked(setEstablishmentCompanies).mockReset()
    vi.mocked(listCompanies).mockReset()
  })

  it('mostra os dados do TSE somente leitura', () => {
    renderPanel()

    expect(screen.getByRole('heading', { name: 'Detalhes do empreendimento' })).toBeInTheDocument()
    expect(screen.getByText('Sincronizado do TSE')).toBeInTheDocument()
    expect(screen.getByText(establishment.document)).toBeInTheDocument()
    expect(screen.getByText('RESTAURANT')).toBeInTheDocument()
    expect(screen.getByText('Gramado - RS, Brasil')).toBeInTheDocument()
    expect(screen.getByText('30 dias')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('spinbutton')).toBeNull()
  })

  it('editar o prazo da fatura: salva só o campo alterado e mostra "Parceiro atualizado"', async () => {
    vi.mocked(updateEstablishment).mockResolvedValue({
      ...establishment,
      invoicePaymentTermDays: 45,
    })

    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    // CNPJ/segmento/localização seguem como contexto, não como input.
    expect(
      screen.getByText('CNPJ, segmento e localização vêm do TSE e só são editáveis por lá.'),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('spinbutton')).toHaveLength(1)

    const save = screen.getByRole('button', { name: 'Salvar' })
    // Sem mudança, nada a salvar.
    expect(save).toBeDisabled()

    fireEvent.change(termInput(), { target: { value: '45' } })
    expect(save).toBeEnabled()
    fireEvent.click(save)

    await waitFor(() =>
      expect(updateEstablishment).toHaveBeenCalledWith('establishment-1', {
        invoicePaymentTermDays: 45,
      }),
    )
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Parceiro atualizado'))
    // Sai do modo edição.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull())
  })

  it('PP-245: editar invalida a lista de parceiros em cache (filtrada, não só establishments.all)', async () => {
    vi.mocked(updateEstablishment).mockResolvedValue({
      ...establishment,
      invoicePaymentTermDays: 45,
    })

    const queryClient = createTestQueryClient()
    // A lista real fica em cache sob uma chave COM params — é essa chave que
    // `establishments.list()` (sem argumento, o bug original) nunca batia.
    const listKey = queryKeys.establishments.list({ search: 'lugano' })
    queryClient.setQueryData(listKey, { items: [establishment], total: 1 })
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBeFalsy()

    renderPanel({ queryClient })

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    fireEvent.change(termInput(), { target: { value: '45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Parceiro atualizado'))
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true)
  })

  it('em branco salva `null` ("sem prazo")', async () => {
    vi.mocked(updateEstablishment).mockResolvedValue({
      ...establishment,
      invoicePaymentTermDays: null,
    })

    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    fireEvent.change(termInput(), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(updateEstablishment).toHaveBeenCalledWith('establishment-1', {
        invoicePaymentTermDays: null,
      }),
    )
  })

  it('prazo inválido mostra o erro e não salva', () => {
    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    fireEvent.change(termInput(), { target: { value: '400' } })

    expect(screen.getByText(TERM_ERROR)).toBeInTheDocument()
    expect(termInput()).toHaveAttribute('aria-invalid', 'true')
    const save = screen.getByRole('button', { name: 'Salvar' })
    expect(save).toBeDisabled()
    fireEvent.click(save)
    expect(updateEstablishment).not.toHaveBeenCalled()

    fireEvent.change(termInput(), { target: { value: '-1' } })
    expect(screen.getByText(TERM_ERROR)).toBeInTheDocument()
    fireEvent.change(termInput(), { target: { value: '1.5' } })
    expect(screen.getByText(TERM_ERROR)).toBeInTheDocument()
    expect(updateEstablishment).not.toHaveBeenCalled()
  })

  it('falha ao salvar mostra o toast de erro original', async () => {
    vi.mocked(updateEstablishment).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 403', status: 403 }),
    )

    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    fireEvent.change(termInput(), { target: { value: '45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Falha ao atualizar parceiro',
        'Seu usuário não tem permissão para editar parceiros.',
      ),
    )
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('Cancelar descarta o rascunho', () => {
    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    fireEvent.change(termInput(), { target: { value: '45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByText('30 dias')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    expect(termInput()).toHaveValue(30)
  })

  it('desativar: confirma no modal, chama deactivateEstablishment e onStatusChanged(false)', async () => {
    vi.mocked(deactivateEstablishment).mockResolvedValue({ ...establishment, active: false })

    const { onStatusChanged } = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: /desativar empreendimento/i }))
    expect(
      await screen.findByRole('heading', { name: 'Desativar empreendimento?' }),
    ).toBeInTheDocument()
    // Só abrir o modal não desativa nada.
    expect(deactivateEstablishment).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Desativar' }))

    await waitFor(() => expect(deactivateEstablishment).toHaveBeenCalledWith('establishment-1'))
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Parceiro desativado'))
    expect(onStatusChanged).toHaveBeenCalledExactlyOnceWith(false)
    expect(screen.queryByRole('heading', { name: 'Desativar empreendimento?' })).toBeNull()
  })

  it('reativar: chama updateEstablishment com active: true e onStatusChanged(true)', async () => {
    vi.mocked(updateEstablishment).mockResolvedValue({ ...establishment, active: true })

    const { onStatusChanged } = renderPanel({ value: { ...establishment, active: false } })

    fireEvent.click(screen.getByRole('button', { name: /ativar empreendimento/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ativar' }))

    await waitFor(() =>
      expect(updateEstablishment).toHaveBeenCalledWith('establishment-1', { active: true }),
    )
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Parceiro ativado'))
    expect(onStatusChanged).toHaveBeenCalledExactlyOnceWith(true)
    expect(screen.queryByRole('heading', { name: 'Ativar empreendimento?' })).toBeNull()
  })

  it('falha ao desativar mostra o toast original e não chama onStatusChanged', async () => {
    vi.mocked(deactivateEstablishment).mockRejectedValue(
      new ApiError({
        message: 'A API respondeu com status 409',
        status: 409,
        code: 'TSE_OWNED_RESOURCE_READ_ONLY',
      }),
    )

    const { onStatusChanged } = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: /desativar empreendimento/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Desativar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Falha ao alterar status do parceiro',
        'Este parceiro é espelhado do TSE: ative ou desative o cadastro no TSE.',
      ),
    )
    expect(onStatusChanged).not.toHaveBeenCalled()
    // O modal continua aberto para nova tentativa ou cancelar.
    expect(screen.getByRole('heading', { name: 'Desativar empreendimento?' })).toBeInTheDocument()
  })

  it('Cancelar fecha o modal de status sem desativar', () => {
    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: /desativar empreendimento/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('heading', { name: 'Desativar empreendimento?' })).toBeNull()
    expect(deactivateEstablishment).not.toHaveBeenCalled()
  })

  it('sem a capability establishmentWrites: edita o prazo, mas não desativa', () => {
    renderPanel({ user: paganaUser({ permissions: ['canManageMasterData'] }) })

    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /desativar empreendimento/i })).toBeNull()
  })

  it('sem canManageMasterData: nenhuma ação de escrita', () => {
    renderPanel({
      user: paganaUser({
        permissions: ['canViewPartnerStatementPage'],
        capabilities: withCapabilities('establishmentWrites'),
      }),
    })

    expect(screen.getByText(establishment.document)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull()
    expect(screen.queryByRole('button', { name: /desativar empreendimento/i })).toBeNull()
  })

  it('usuário não Pagana: nenhuma ação de escrita', () => {
    renderPanel({
      user: paganaUser({
        pagana: false,
        permissions: ['canManageMasterData'],
        capabilities: withCapabilities('establishmentWrites'),
      }),
    })

    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull()
    expect(screen.queryByRole('button', { name: /desativar empreendimento/i })).toBeNull()
  })

  describe('empresas clientes', () => {
    it('mostra as empresas já classificadas, somente leitura', () => {
      renderPanel({
        value: {
          ...establishment,
          companies: [company(), company({ id: 'company-beta', name: 'SPE Beta', acronym: null })],
        },
      })

      expect(screen.getByRole('heading', { name: 'Empresas clientes' })).toBeInTheDocument()
      expect(screen.getByText('SPE Aurora')).toBeInTheDocument()
      expect(screen.getByText('SPE Beta')).toBeInTheDocument()
    })

    it('sem nenhuma empresa classificada: mostra o aviso', () => {
      renderPanel()

      expect(screen.getByText('Nenhuma empresa classificada.')).toBeInTheDocument()
    })

    it('editar: busca o catálogo, adiciona uma empresa e salva', async () => {
      const user = userEvent.setup()
      vi.mocked(listCompanies).mockResolvedValue({
        items: [company(), company({ id: 'company-beta', name: 'SPE Beta', acronym: null })],
        total: 2,
        limit: 200,
        offset: 0,
      })
      vi.mocked(setEstablishmentCompanies).mockResolvedValue({
        ...establishment,
        companies: [company()],
      })

      renderPanel()

      fireEvent.click(screen.getByRole('button', { name: /editar empresas/i }))
      expect(listCompanies).toHaveBeenCalled()

      await user.click(await screen.findByPlaceholderText('Buscar empresa...'))
      await user.click(await screen.findByRole('option', { name: /SPE Aurora/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

      expect(screen.getByText('SPE Aurora')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Salvar empresas' }))

      await waitFor(() =>
        expect(setEstablishmentCompanies).toHaveBeenCalledWith('establishment-1', [
          'company-aurora',
        ]),
      )
      await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Parceiro atualizado'))
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Salvar empresas' })).toBeNull(),
      )
    })

    it('remover uma empresa do rascunho antes de salvar', async () => {
      vi.mocked(listCompanies).mockResolvedValue({
        items: [company()],
        total: 1,
        limit: 200,
        offset: 0,
      })

      renderPanel({
        value: {
          ...establishment,
          companies: [company(), company({ id: 'company-beta', name: 'SPE Beta', acronym: null })],
        },
      })

      fireEvent.click(screen.getByRole('button', { name: /editar empresas/i }))
      fireEvent.click(await screen.findByRole('button', { name: 'Remover SPE Beta' }))

      expect(screen.queryByText('SPE Beta')).toBeNull()
      expect(screen.getByText('SPE Aurora')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Salvar empresas' }))
      await waitFor(() =>
        expect(setEstablishmentCompanies).toHaveBeenCalledWith('establishment-1', [
          'company-aurora',
        ]),
      )
    })

    it('Cancelar descarta o rascunho de empresas', async () => {
      vi.mocked(listCompanies).mockResolvedValue({
        items: [company({ id: 'company-beta', name: 'SPE Beta', acronym: null })],
        total: 1,
        limit: 200,
        offset: 0,
      })

      renderPanel({ value: { ...establishment, companies: [company()] } })

      fireEvent.click(screen.getByRole('button', { name: /editar empresas/i }))
      fireEvent.click(await screen.findByRole('button', { name: 'Remover SPE Aurora' }))
      expect(screen.queryByText('SPE Aurora')).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

      expect(screen.getByText('SPE Aurora')).toBeInTheDocument()
      expect(setEstablishmentCompanies).not.toHaveBeenCalled()
    })

    it('falha ao salvar empresas mostra o toast de erro original', async () => {
      vi.mocked(listCompanies).mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
      vi.mocked(setEstablishmentCompanies).mockRejectedValue(
        new ApiError({ message: 'A API respondeu com status 403', status: 403 }),
      )

      renderPanel({ value: { ...establishment, companies: [company()] } })

      fireEvent.click(screen.getByRole('button', { name: /editar empresas/i }))
      fireEvent.click(screen.getByRole('button', { name: 'Salvar empresas' }))

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Falha ao atualizar parceiro',
          'Seu usuário não tem permissão para editar parceiros.',
        ),
      )
    })

    it('sem canManageMasterData: empresas somente leitura, sem botão de editar', () => {
      renderPanel({
        user: paganaUser({
          permissions: ['canViewPartnerStatementPage'],
          capabilities: withCapabilities('establishmentWrites'),
        }),
        value: { ...establishment, companies: [company()] },
      })

      expect(screen.getByText('SPE Aurora')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /editar empresas/i })).toBeNull()
    })

    it('não-Pagana com canManageMasterData: edita empresas mesmo sem poder editar o prazo', () => {
      renderPanel({
        user: paganaUser({
          pagana: false,
          permissions: ['canManageMasterData'],
          capabilities: withCapabilities('establishmentWrites'),
        }),
      })

      // A rota real (PUT .../companies) exige só canManageMasterData, sem
      // Pagana — ao contrário de editar o prazo e desativar, que exigem os
      // dois (ver PartnerSettingsPanel.tsx).
      expect(screen.getByRole('button', { name: /editar empresas/i })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^editar$/i })).toBeNull()
    })
  })
})
