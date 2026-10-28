import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../test/renderWithProviders'
import { ExceptionDetailPage } from './ExceptionDetailPage'
import {
  adjudicateException,
  getException,
  type ExceptionDetail,
} from '../../features/exceptions/api/exceptions-api'
import { listAudit } from '../../features/audit/api/audit-api'
import { ApiError } from '../../lib/api/api-error'

vi.mock('../../features/exceptions/api/exceptions-api', () => ({
  getException: vi.fn(),
  adjudicateException: vi.fn(),
}))
vi.mock('../../features/audit/api/audit-api', () => ({ listAudit: vi.fn() }))

const mockGetException = vi.mocked(getException)
const mockAdjudicate = vi.mocked(adjudicateException)
const mockListAudit = vi.mocked(listAudit)

function detail(over: Partial<ExceptionDetail> = {}): ExceptionDetail {
  return {
    id: 'e1',
    protocolCode: '482913',
    provisionalCode: false,
    establishment: { id: 'est-1', name: 'Churrascaria Boi na Brasa', city: 'Goiânia' },
    valueClaimedCents: 5000,
    note: 'Cliente alega voucher não funcionou.',
    attachmentKeys: ['k1'],
    status: 'OPEN',
    openedByUser: { id: 'u1', name: 'Ana Operadora' },
    openedAt: '2026-10-01T12:00:00.000Z',
    recordedAt: '2026-10-01T12:00:05.000Z',
    offline: false,
    attachments: [{ key: 'k1', present: true, viewUrl: 'https://s3.example/k1' }],
    ...over,
  }
}

function render(id = 'e1', permissions: string[] = ['canAdjudicateExceptions']) {
  return renderWithProviders(
    <Routes>
      <Route path="/excecoes/:id" element={<ExceptionDetailPage />} />
    </Routes>,
    { user: paganaUser({ permissions }), initialEntries: [`/excecoes/${id}`] },
  )
}

afterEach(() => vi.clearAllMocks())

describe('ExceptionDetailPage', () => {
  it('mostra nota, valor, quem abriu e a evidência presente', async () => {
    mockGetException.mockResolvedValue(detail())
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    render()

    expect(await screen.findByText('Cliente alega voucher não funcionou.')).toBeInTheDocument()
    expect(screen.getByText('R$ 50,00')).toBeInTheDocument()
    expect(screen.getByText('Ana Operadora')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Abrir evidência/ })).toHaveAttribute(
      'href',
      'https://s3.example/k1',
    )
  })

  it('evidência ausente mostra "Arquivo não encontrado"', async () => {
    mockGetException.mockResolvedValue(detail({ attachments: [{ key: 'k1', present: false }] }))
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    render()

    expect(await screen.findByText('Arquivo não encontrado')).toBeInTheDocument()
  })

  it('PP-62: storage sem resposta (UNAVAILABLE, sem `present`) não vira "sem evidência"', async () => {
    mockGetException.mockResolvedValue(
      detail({ attachments: [{ key: 'k1', status: 'UNAVAILABLE', error: 'STORAGE_UNAVAILABLE' }] }),
    )
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    render()

    expect(
      await screen.findByText(/Não foi possível consultar o arquivo agora/),
    ).toBeInTheDocument()
    expect(screen.queryByText('Arquivo não encontrado')).not.toBeInTheDocument()
  })

  it('AC8: sem canViewAudit não mostra o Histórico nem chama GET /audit', async () => {
    mockGetException.mockResolvedValue(detail())
    render('e1', ['canRegisterManualException'])

    expect(await screen.findByText('Cliente alega voucher não funcionou.')).toBeInTheDocument()
    expect(screen.queryByText('Histórico')).not.toBeInTheDocument()
    expect(mockListAudit).not.toHaveBeenCalled()
  })

  it('com canViewAudit o Histórico aparece, por GET /audit da exceção', async () => {
    mockGetException.mockResolvedValue(detail())
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    render('e1', ['canAdjudicateExceptions', 'canViewAudit'])

    expect(await screen.findByText('Histórico')).toBeInTheDocument()
    await waitFor(() =>
      expect(mockListAudit).toHaveBeenCalledWith(
        expect.objectContaining({ entity: 'Exception', entityId: 'e1' }),
      ),
    )
  })

  it('sem canAdjudicateExceptions não mostra o botão Adjudicar', async () => {
    mockGetException.mockResolvedValue(detail())
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    render('e1', ['canRegisterManualException'])

    await screen.findByText('Cliente alega voucher não funcionou.')
    expect(screen.queryByRole('button', { name: 'Adjudicar' })).not.toBeInTheDocument()
  })

  it('aprovar parcial exige valor positivo ≤ reclamado', async () => {
    mockGetException.mockResolvedValue(detail({ valueClaimedCents: 5000 }))
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    render()

    await userEvent.click(await screen.findByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByLabelText('Aprovar parcial'))

    const confirmButton = screen.getByRole('button', { name: 'Adjudicar' })
    expect(confirmButton).toBeDisabled()

    await userEvent.type(screen.getByPlaceholderText('0,00'), '60,00')
    expect(confirmButton).toBeDisabled()
    expect(screen.getByText(/no máximo R\$ 50,00/)).toBeInTheDocument()

    await userEvent.clear(screen.getByPlaceholderText('0,00'))
    await userEvent.type(screen.getByPlaceholderText('0,00'), '30,00')
    // Parcial também exige motivo (regra de produto).
    expect(confirmButton).toBeDisabled()
    await userEvent.type(screen.getByRole('textbox', { name: /Motivo/ }), 'Acordo com o parceiro')
    expect(confirmButton).toBeEnabled()
  })

  it('evidência PRESENT sem link assinado não vira "Arquivo não encontrado"', async () => {
    mockGetException.mockResolvedValue(detail({ attachments: [{ key: 'k1', status: 'PRESENT' }] }))
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    render()

    expect(
      await screen.findByText(/Não foi possível consultar o arquivo agora/),
    ).toBeInTheDocument()
    expect(screen.queryByText('Arquivo não encontrado')).not.toBeInTheDocument()
  })

  it('na confirmação os campos travam; "Voltar" destrava', async () => {
    mockGetException.mockResolvedValue(detail())
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    render()

    await userEvent.click(await screen.findByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByLabelText('Aprovar integral'))
    await userEvent.click(screen.getByRole('button', { name: 'Adjudicar' }))

    expect(screen.getByLabelText('Rejeitar')).toBeDisabled()
    expect(screen.getByLabelText('Aprovar parcial')).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(screen.getByLabelText('Rejeitar')).toBeEnabled()
  })

  it('409 com a releitura falhando: o aviso aparece mesmo assim e o "Adjudicar" não volta', async () => {
    mockGetException.mockResolvedValueOnce(detail())
    mockGetException.mockRejectedValue(new ApiError({ message: 'x', status: 503 }))
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    mockAdjudicate.mockRejectedValue(
      new ApiError({ message: 'x', status: 409, code: 'EXCEPTION_ALREADY_ADJUDICATED' }),
    )
    render()

    await userEvent.click(await screen.findByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByLabelText('Aprovar integral'))
    await userEvent.click(screen.getByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar veredito' }))

    expect(await screen.findByText(/já foi decidida por outra pessoa/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adjudicar' })).not.toBeInTheDocument()
  })

  it('veredito parcial mostra o motivo obrigatório', async () => {
    mockGetException.mockResolvedValue(
      detail({
        status: 'SETTLED_PARTIAL',
        decision: 'SETTLED_PARTIAL',
        valueSettledCents: 1800,
        reason: 'comprovante ilegível',
        adjudicatedByUser: { id: 'u2', name: 'Carlos GAV' },
        adjudicatedAt: '2026-10-02T09:00:00.000Z',
      }),
    )
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    render()

    expect(await screen.findByText('Motivo: comprovante ilegível')).toBeInTheDocument()
  })

  it('veredito aceito entra no cache na hora: o "Adjudicar" não volta', async () => {
    mockGetException.mockResolvedValueOnce(detail())
    mockGetException.mockImplementation(() => new Promise(() => {}))
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    mockAdjudicate.mockResolvedValue(
      detail({ status: 'APPROVED', decision: 'APPROVED', valueSettledCents: 5000 }),
    )
    render()

    await userEvent.click(await screen.findByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByLabelText('Aprovar integral'))
    await userEvent.click(screen.getByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar veredito' }))

    expect(await screen.findByText(/Aprovada integralmente/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adjudicar' })).not.toBeInTheDocument()
  })

  it('aprovar integral não manda valueSettledCents nem exige motivo', async () => {
    mockGetException.mockResolvedValue(detail())
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    mockAdjudicate.mockResolvedValue(detail({ status: 'APPROVED', decision: 'APPROVED' }))
    render()

    await userEvent.click(await screen.findByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByLabelText('Aprovar integral'))
    await userEvent.click(screen.getByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar veredito' }))

    await waitFor(() =>
      expect(mockAdjudicate).toHaveBeenCalledWith('e1', {
        decision: 'APPROVED',
        valueSettledCents: undefined,
        reason: undefined,
      }),
    )
  })

  it('AC5: parcial sem motivo não confirma; só espaços também não (regra de produto, a API só exige em REJECTED)', async () => {
    mockGetException.mockResolvedValue(detail({ valueClaimedCents: 5000 }))
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    mockAdjudicate.mockResolvedValue(detail({ status: 'SETTLED_PARTIAL' }))
    render()

    await userEvent.click(await screen.findByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByLabelText('Aprovar parcial'))
    await userEvent.type(screen.getByPlaceholderText('0,00'), '30,00')

    const confirmButton = screen.getByRole('button', { name: 'Adjudicar' })
    expect(confirmButton).toBeDisabled()
    await userEvent.type(screen.getByRole('textbox', { name: /Motivo/ }), '   ')
    expect(confirmButton).toBeDisabled()
    await userEvent.click(confirmButton)
    expect(mockAdjudicate).not.toHaveBeenCalled()

    await userEvent.type(screen.getByRole('textbox', { name: /Motivo/ }), 'Acordo com o parceiro')
    expect(confirmButton).toBeEnabled()
    await userEvent.click(confirmButton)
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar veredito' }))

    await waitFor(() =>
      expect(mockAdjudicate).toHaveBeenCalledWith('e1', {
        decision: 'SETTLED_PARTIAL',
        valueSettledCents: 3000,
        reason: 'Acordo com o parceiro',
      }),
    )
  })

  it('review: motivo digitado em Rejeitar não vai junto se a decisão virar Aprovar integral', async () => {
    mockGetException.mockResolvedValue(detail())
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    mockAdjudicate.mockResolvedValue(detail({ status: 'APPROVED', decision: 'APPROVED' }))
    render('e1', ['canAdjudicateExceptions', 'canViewAudit'])

    await userEvent.click(await screen.findByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByLabelText('Rejeitar'))
    await userEvent.type(screen.getByRole('textbox', { name: /Motivo/ }), 'nota ilegível')
    await userEvent.click(screen.getByLabelText('Aprovar integral'))
    await userEvent.click(screen.getByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar veredito' }))

    await waitFor(() =>
      expect(mockAdjudicate).toHaveBeenCalledWith('e1', {
        decision: 'APPROVED',
        valueSettledCents: undefined,
        reason: undefined,
      }),
    )
    // O Histórico relê depois do veredito (a adjudicação grava na auditoria).
    await waitFor(() => expect(mockListAudit).toHaveBeenCalledTimes(2))
  })

  it('rejeitar exige motivo', async () => {
    mockGetException.mockResolvedValue(detail())
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    render()

    await userEvent.click(await screen.findByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByLabelText('Rejeitar'))
    expect(screen.getByRole('button', { name: 'Adjudicar' })).toBeDisabled()
  })

  it('409 EXCEPTION_ALREADY_ADJUDICATED mostra quem decidiu e não altera nada', async () => {
    mockGetException.mockResolvedValueOnce(detail())
    mockListAudit.mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    mockAdjudicate.mockRejectedValue(
      new ApiError({ message: 'x', status: 409, code: 'EXCEPTION_ALREADY_ADJUDICATED' }),
    )
    render()

    await userEvent.click(await screen.findByRole('button', { name: 'Adjudicar' }))
    await userEvent.click(screen.getByLabelText('Aprovar integral'))
    await userEvent.click(screen.getByRole('button', { name: 'Adjudicar' }))

    mockGetException.mockResolvedValueOnce(
      detail({
        status: 'APPROVED',
        decision: 'APPROVED',
        valueSettledCents: 5000,
        adjudicatedByUser: { id: 'u2', name: 'Carlos GAV' },
        adjudicatedAt: '2026-10-02T09:00:00.000Z',
      }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar veredito' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta exceção já foi decidida por Carlos GAV',
    )
    expect(screen.queryByRole('button', { name: 'Confirmar veredito' })).not.toBeInTheDocument()
  })
})
