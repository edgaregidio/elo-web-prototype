import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { InvoiceUploadCard } from './InvoiceUploadCard'
import { presignUpload, uploadFileToPresignedUrl } from '../../uploads/api/uploads-api'
import { ATTACHMENT_TYPE_MESSAGE } from '../../uploads/statement-attachment'
import { attachStatementDocument, transitionStatement } from '../../statements/api/statements-api'
import type { StatementDetail, StatementStatus } from '../../statements/types/statement.types'
import { httpError } from '../../../lib/errors'

const perm = vi.hoisted(() => ({ attach: true }))
vi.mock('../../auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: (p: string) => p === 'canAttachFilesToGav' && perm.attach }),
}))
vi.mock('../../uploads/api/uploads-api', () => ({
  presignUpload: vi.fn(),
  uploadFileToPresignedUrl: vi.fn(),
}))
vi.mock('../../statements/api/statements-api', () => ({
  attachStatementDocument: vi.fn(),
  transitionStatement: vi.fn(),
}))
vi.mock('../../../components/@core/CustomToast', () => ({ notify: { success: vi.fn() } }))

const statement = (status: StatementStatus = 'PENDING_ATTACHMENT', attachment = null) =>
  ({ id: 's1', status, attachment }) as Pick<StatementDetail, 'id' | 'status' | 'attachment'>

function renderCard(props = statement()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <InvoiceUploadCard statement={props} />
    </QueryClientProvider>,
  )
}

const choose = (file: File) =>
  fireEvent.change(screen.getByLabelText(/Arquivo da nota fiscal/), { target: { files: [file] } })
const pdf = new File([new Uint8Array(500)], 'nf.pdf', { type: 'application/pdf' })

beforeEach(() => {
  vi.resetAllMocks()
  perm.attach = true
  vi.mocked(presignUpload).mockResolvedValue({ key: 'k1', url: 'https://s/u', expiresAt: 'x' })
  vi.mocked(uploadFileToPresignedUrl).mockResolvedValue(undefined)
  vi.mocked(attachStatementDocument).mockResolvedValue({ id: 's1' } as StatementDetail)
  vi.mocked(transitionStatement).mockResolvedValue({
    id: 's1',
    status: 'SUBMITTED',
  } as StatementDetail)
})

describe('InvoiceUploadCard', () => {
  it('sem canAttachFilesToGav não há botão nem campo de arquivo', () => {
    perm.attach = false
    const { container } = renderCard()
    expect(container).toBeEmptyDOMElement()
  })

  it.each<StatementStatus>(['OPEN', 'CLOSED', 'SUBMITTED', 'IN_REVIEW', 'APPROVED', 'PAID'])(
    'em %s não renderiza o envio',
    (status) => {
      const { container } = renderCard(statement(status))
      expect(container).toBeEmptyDOMElement()
    },
  )

  it('em PENDING_ATTACHMENT com a flag mostra o campo (accept da allow-list) e o botão, desabilitado sem arquivo', () => {
    renderCard()
    expect(screen.getByLabelText(/Arquivo da nota fiscal/)).toHaveAttribute(
      'accept',
      'application/pdf,image/jpeg,image/png,image/webp',
    )
    expect(screen.getByRole('button', { name: 'Enviar nota fiscal' })).toBeDisabled()
  })

  it('arquivo de tipo inválido é recusado ao escolher, com mensagem própria, e nada é chamado', () => {
    renderCard()
    choose(new File(['x'], 'a.gif', { type: 'image/gif' }))
    expect(screen.getByRole('alert')).toHaveTextContent(ATTACHMENT_TYPE_MESSAGE)
    expect(screen.getByRole('button', { name: 'Enviar nota fiscal' })).toBeDisabled()
    expect(presignUpload).not.toHaveBeenCalled()
  })

  it('barra de progresso reflete o PUT e o botão fica desabilitado durante o envio', async () => {
    let finish!: () => void
    vi.mocked(uploadFileToPresignedUrl).mockImplementation(
      (_u, _f, options) =>
        new Promise<void>((resolve) => {
          options?.onProgress?.(60)
          finish = () => resolve()
        }),
    )
    renderCard()
    choose(pdf)
    fireEvent.click(screen.getByRole('button', { name: 'Enviar nota fiscal' }))

    const bar = await screen.findByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '60')
    expect(screen.getByText('60%')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enviar nota fiscal' })).toBeDisabled()
    expect(screen.getByLabelText(/Arquivo da nota fiscal/)).toBeDisabled()

    await act(async () => finish())
    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('s1', { action: 'SUBMIT' }),
    )
    await waitFor(() => expect(screen.queryByRole('progressbar')).not.toBeInTheDocument())
  })

  it('falha no attach mostra a mensagem do dicionário', async () => {
    vi.mocked(attachStatementDocument).mockRejectedValue(
      httpError('statement.attach', 409, { technicalMessage: 'x' }),
    )
    renderCard()
    choose(pdf)
    fireEvent.click(screen.getByRole('button', { name: 'Enviar nota fiscal' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este extrato não aceita mais anexos na situação atual.',
    )
  })

  it('SUBMIT falhou depois do attach: "Anexo gravado, envio pendente" e repetir só o SUBMIT', async () => {
    vi.mocked(transitionStatement).mockRejectedValueOnce(
      httpError('statement.transition', 500, { technicalMessage: 'x' }),
    )
    renderCard()
    choose(pdf)
    fireEvent.click(screen.getByRole('button', { name: 'Enviar nota fiscal' }))

    expect(await screen.findByText('Anexo gravado, envio pendente')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Repetir envio' }))
    await waitFor(() => expect(transitionStatement).toHaveBeenCalledTimes(2))
    expect(presignUpload).toHaveBeenCalledTimes(1)
    expect(attachStatementDocument).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(screen.queryByText('Anexo gravado, envio pendente')).not.toBeInTheDocument(),
    )
  })

  it('NF já gravada antes (recarregou a página) oferece repetir só o SUBMIT', () => {
    renderCard(statement('PENDING_ATTACHMENT', { key: 'k', status: 'PRESENT' } as never))
    expect(screen.getByText('Anexo gravado, envio pendente')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Repetir envio' })).toBeInTheDocument()
  })
})
