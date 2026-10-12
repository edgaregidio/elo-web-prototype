import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  paganaUser,
  renderWithProviders,
  withCapabilities,
} from '../../../test/renderWithProviders'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import type { User } from '../../auth/types/auth.types'
import type { Establishment } from '../../establishments/types/establishment.types'
import {
  deactivateEstablishment,
  updateEstablishment,
} from '../../establishments/api/establishments-api'
import { PartnerSettingsPanel } from './PartnerSettingsPanel'

const establishment: Establishment = {
  id: 'establishment-1',
  name: 'LUGANO',
  document: '12.345.678/0001-00',
  city: 'Gramado - RS',
  segment: 'RESTAURANT',
  active: true,
  invoicePaymentTermDays: 30,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

vi.mock('../../establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(),
  updateEstablishment: vi.fn(),
  deactivateEstablishment: vi.fn(),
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
}: { user?: User; onStatusChanged?: (nextActive: boolean) => void; value?: Establishment } = {}) {
  renderWithProviders(
    <PartnerSettingsPanel establishment={value} onStatusChanged={onStatusChanged} />,
    { user },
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

    fireEvent.click(screen.getByRole('button', { name: /editar/i }))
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

  it('em branco salva `null` ("sem prazo")', async () => {
    vi.mocked(updateEstablishment).mockResolvedValue({
      ...establishment,
      invoicePaymentTermDays: null,
    })

    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: /editar/i }))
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

    fireEvent.click(screen.getByRole('button', { name: /editar/i }))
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

    fireEvent.click(screen.getByRole('button', { name: /editar/i }))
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

    fireEvent.click(screen.getByRole('button', { name: /editar/i }))
    fireEvent.change(termInput(), { target: { value: '45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByText('30 dias')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /editar/i }))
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

    expect(screen.getByRole('button', { name: /editar/i })).toBeInTheDocument()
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
    expect(screen.queryByRole('button', { name: /editar/i })).toBeNull()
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

    expect(screen.queryByRole('button', { name: /editar/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /desativar empreendimento/i })).toBeNull()
  })
})
