import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { ApiError } from '../../../lib/api/api-error'
import {
  StatementInvoicePanel,
  type StatementInvoicePanelStatement,
} from './StatementInvoicePanel'
import type { StatementDetail } from '../types/statement.types'

vi.mock('../api/statements-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/statements-api')>()
  return {
    ...actual,
    getStatementDetail: vi.fn(),
    attachStatementDocument: vi.fn(),
    removeStatementAttachment: vi.fn(),
    transitionStatement: vi.fn(),
  }
})

vi.mock('../../uploads/api/uploads-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../uploads/api/uploads-api')>()
  return {
    ...actual,
    presignUpload: vi.fn(),
    uploadFileToPresignedUrl: vi.fn(),
  }
})

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

import {
  attachStatementDocument,
  getStatementDetail,
  removeStatementAttachment,
  transitionStatement,
} from '../api/statements-api'
import { presignUpload, uploadFileToPresignedUrl } from '../../uploads/api/uploads-api'
import { notify } from '../../../components/@core/CustomToast'

function detail(overrides: Partial<StatementDetail> = {}): StatementDetail {
  return {
    id: 'statement-1',
    period: '2026-08',
    status: 'SUBMITTED',
    consumedCount: 10,
    consumedTotalCents: 100000,
    exceptionsApprovedCount: 0,
    exceptionsTotalCents: 0,
    totalDueCents: 100000,
    attachment: { key: 'k', present: true },
    statusChangedAt: '2026-09-01T00:00:00.000Z',
    ...overrides,
  }
}

function pdfFile(name = 'nf.pdf', size = 1024) {
  const file = new File([new Uint8Array(1)], name, { type: 'application/pdf' })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

function renderPanel(
  statement: StatementInvoicePanelStatement,
  options: {
    permissions?: string[]
    onChanged?: (d: StatementDetail) => void
    onModalOpenChange?: (open: boolean) => void
  } = {},
) {
  const onChanged = options.onChanged ?? vi.fn()
  renderWithProviders(
    <StatementInvoicePanel
      statement={statement}
      establishmentName="LUGANO"
      period="2026-08"
      onChanged={onChanged}
      onModalOpenChange={options.onModalOpenChange}
    />,
    { user: paganaUser({ permissions: options.permissions ?? ['canReviewStatements'] }) },
  )
  return { onChanged }
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('StatementInvoicePanel', () => {
  it('mostra "Enviar NF" quando aguardando e o usuário pode revisar', () => {
    renderPanel({ id: 's1', status: 'PENDING_ATTACHMENT', attachment: null })

    expect(screen.getByText('Aguardando NF')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /enviar nf/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ver nf/i })).not.toBeInTheDocument()
  })

  it('não mostra enviar, substituir ou excluir sem canReviewStatements', () => {
    renderPanel(
      { id: 's1', status: 'PENDING_ATTACHMENT', attachment: null },
      { permissions: [] },
    )

    expect(screen.queryByRole('button', { name: /enviar nf/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /substituir/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Excluir NF')).not.toBeInTheDocument()
  })

  it('só oferece ver/baixar, sem ações de escrita, quando aprovado', () => {
    renderPanel({
      id: 's1',
      status: 'APPROVED',
      attachment: { key: 'k', present: true },
    })

    expect(screen.getByRole('button', { name: /ver nf/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /enviar nf/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /substituir/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Excluir NF')).not.toBeInTheDocument()
  })

  it('barra um arquivo de formato não aceito antes de chamar a API', async () => {
    const user = userEvent.setup()
    renderPanel({ id: 's1', status: 'PENDING_ATTACHMENT', attachment: null })

    await user.click(screen.getByRole('button', { name: /enviar nf/i }))
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const badFile = new File(['a'], 'nf.txt', { type: 'text/plain' })
    // `userEvent.upload` filtra pelo `accept` do input (como um browser real
    // faria); o caso que este teste cobre é justamente o navegador deixando
    // passar um arquivo que o `accept` não barrou — ex.: extensão trocada.
    fireEvent.change(input, { target: { files: [badFile] } })

    expect(await screen.findByText('Formato não aceito')).toBeInTheDocument()
    expect(presignUpload).not.toHaveBeenCalled()
  })

  it('barra um arquivo cujo "type" colide com uma chave herdada de Object.prototype', async () => {
    const user = userEvent.setup()
    renderPanel({ id: 's1', status: 'PENDING_ATTACHMENT', attachment: null })

    await user.click(screen.getByRole('button', { name: /enviar nf/i }))
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    // `'constructor' in {}` é `true` (herdado de `Object.prototype`) — a
    // validação não pode usar `in` para checar o mapa de mimes aceitos.
    const trickyFile = new File(['a'], 'nf', { type: 'constructor' })
    fireEvent.change(input, { target: { files: [trickyFile] } })

    expect(await screen.findByText('Formato não aceito')).toBeInTheDocument()
    expect(presignUpload).not.toHaveBeenCalled()
  })

  it('barra um arquivo maior que 10 MB antes de chamar a API', async () => {
    const user = userEvent.setup()
    renderPanel({ id: 's1', status: 'PENDING_ATTACHMENT', attachment: null })

    await user.click(screen.getByRole('button', { name: /enviar nf/i }))
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const bigFile = pdfFile('nf.pdf', 11 * 1024 * 1024)
    await user.upload(input, bigFile)

    expect(await screen.findByText('Arquivo maior que 10 MB')).toBeInTheDocument()
    expect(presignUpload).not.toHaveBeenCalled()
  })

  it('envia a NF: presign, PUT, attach e SUBMIT nesta ordem', async () => {
    const user = userEvent.setup()
    const calls: string[] = []
    vi.mocked(presignUpload).mockImplementation(async () => {
      calls.push('presign')
      return { key: 'key-1', url: 'https://s3.example/put', expiresAt: '2026-01-01T00:00:00Z' }
    })
    vi.mocked(uploadFileToPresignedUrl).mockImplementation(async () => {
      calls.push('put')
    })
    vi.mocked(attachStatementDocument).mockImplementation(async () => {
      calls.push('attach')
      return detail({ status: 'PENDING_ATTACHMENT' })
    })
    vi.mocked(transitionStatement).mockImplementation(async () => {
      calls.push('submit')
      return detail({ status: 'SUBMITTED' })
    })

    const { onChanged } = renderPanel({ id: 's1', status: 'PENDING_ATTACHMENT', attachment: null })

    await user.click(screen.getByRole('button', { name: /enviar nf/i }))
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await user.upload(input, pdfFile())
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    await waitFor(() => expect(transitionStatement).toHaveBeenCalled())
    expect(calls).toEqual(['presign', 'put', 'attach', 'submit'])
    expect(presignUpload).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'STATEMENT_ATTACHMENT', statementId: 's1' }),
    )
    expect(transitionStatement).toHaveBeenCalledWith('s1', { action: 'SUBMIT' })
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ status: 'SUBMITTED' }))
    expect(notify.success).toHaveBeenCalled()
  })

  it('attach ok mas SUBMIT falhando ainda assim recarrega o detalhe (NF já foi salva)', async () => {
    const user = userEvent.setup()
    vi.mocked(presignUpload).mockResolvedValue({
      key: 'key-1',
      url: 'https://s3.example/put',
      expiresAt: '2026-01-01T00:00:00Z',
    })
    vi.mocked(uploadFileToPresignedUrl).mockResolvedValue(undefined)
    vi.mocked(attachStatementDocument).mockResolvedValue(detail({ status: 'PENDING_ATTACHMENT' }))
    vi.mocked(transitionStatement).mockRejectedValue(new Error('network blip'))
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({ status: 'PENDING_ATTACHMENT', attachment: { key: 'key-1', present: true } }),
    )

    const { onChanged } = renderPanel({ id: 's1', status: 'PENDING_ATTACHMENT', attachment: null })

    await user.click(screen.getByRole('button', { name: /enviar nf/i }))
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await user.upload(input, pdfFile())
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledWith('s1'))
    expect(onChanged).toHaveBeenCalledWith(
      expect.objectContaining({ attachment: expect.objectContaining({ present: true }) }),
    )
    expect(notify.error).toHaveBeenCalledWith(
      'NF salva, mas não enviada para análise',
      expect.any(String),
    )
  })

  it('Escape fecha o modal de envio sem disparar nenhuma chamada', async () => {
    const user = userEvent.setup()
    renderPanel({ id: 's1', status: 'PENDING_ATTACHMENT', attachment: null })

    await user.click(screen.getByRole('button', { name: /enviar nf/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(presignUpload).not.toHaveBeenCalled()
  })

  it('um 409 STATEMENT_ATTACHMENT_EXISTS recarrega o detalhe e avisa', async () => {
    const user = userEvent.setup()
    vi.mocked(presignUpload).mockResolvedValue({
      key: 'key-1',
      url: 'https://s3.example/put',
      expiresAt: '2026-01-01T00:00:00Z',
    })
    vi.mocked(uploadFileToPresignedUrl).mockResolvedValue(undefined)
    vi.mocked(attachStatementDocument).mockRejectedValue(
      new ApiError({ message: 'conflict', status: 409, code: 'STATEMENT_ATTACHMENT_EXISTS' }),
    )
    vi.mocked(getStatementDetail).mockResolvedValue(detail({ status: 'SUBMITTED' }))

    const { onChanged } = renderPanel({ id: 's1', status: 'PENDING_ATTACHMENT', attachment: null })

    await user.click(screen.getByRole('button', { name: /enviar nf/i }))
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await user.upload(input, pdfFile())
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledWith('s1'))
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ status: 'SUBMITTED' }))
    expect(notify.error).toHaveBeenCalledWith(
      'Erro ao enviar a NF',
      'Já existe uma NF neste extrato; exclua-a antes de enviar outra',
    )
  })

  it('exclui a NF com confirmação', async () => {
    const user = userEvent.setup()
    vi.mocked(removeStatementAttachment).mockResolvedValue(
      detail({ status: 'PENDING_ATTACHMENT', attachment: null }),
    )

    const { onChanged } = renderPanel({
      id: 's1',
      status: 'SUBMITTED',
      attachment: { key: 'k', present: true },
    })

    await user.click(screen.getByLabelText('Excluir NF'))
    expect(screen.getByText(/O extrato volta para "Aguardando NF"/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Excluir' }))

    await waitFor(() => expect(removeStatementAttachment).toHaveBeenCalledWith('s1', { reason: undefined }))
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ status: 'PENDING_ATTACHMENT' }))
  })

  it('substituir exclui e já abre o envio da nova NF', async () => {
    const user = userEvent.setup()
    vi.mocked(removeStatementAttachment).mockResolvedValue(
      detail({ status: 'PENDING_ATTACHMENT', attachment: null }),
    )

    renderPanel({
      id: 's1',
      status: 'REJECTED',
      attachment: { key: 'k', present: true },
    })

    await user.click(screen.getByRole('button', { name: /substituir/i }))
    await user.click(screen.getByRole('button', { name: 'Excluir' }))

    await waitFor(() => expect(removeStatementAttachment).toHaveBeenCalled())
    expect(await screen.findByText('Reenviar Nota Fiscal')).toBeInTheDocument()
  })

  it('arquivo não encontrado libera a lixeira mesmo sem o objeto no bucket', () => {
    renderPanel({
      id: 's1',
      status: 'SUBMITTED',
      attachment: { key: 'k', present: false },
    })

    expect(screen.getByText('Arquivo não encontrado')).toBeInTheDocument()
    expect(screen.getByLabelText('Excluir NF')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ver nf/i })).not.toBeInTheDocument()
  })

  it('o anexo já gravado mas sem SUBMIT oferece "Enviar para análise", chamando só o SUBMIT', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatement).mockResolvedValue(detail({ status: 'SUBMITTED' }))
    const { onChanged } = renderPanel({
      id: 's1',
      status: 'PENDING_ATTACHMENT',
      attachment: { key: 'k', present: true },
    })

    const resend = screen.getByRole('button', { name: /enviar para análise/i })
    // Nem "Enviar NF" (que pede um arquivo novo) nem "Substituir" fazem
    // sentido aqui: o documento já está salvo, só o SUBMIT falhou antes.
    expect(screen.queryByRole('button', { name: 'Enviar NF' })).not.toBeInTheDocument()
    await user.click(resend)

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('s1', { action: 'SUBMIT' }),
    )
    expect(presignUpload).not.toHaveBeenCalled()
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ status: 'SUBMITTED' }))
  })

  it('storage indisponível não vira "arquivo não encontrado": avisa e oferece consultar de novo (PP-62)', async () => {
    const user = userEvent.setup()
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({
        status: 'SUBMITTED',
        attachment: { key: 'k', status: 'PRESENT', present: true, url: 'https://s3.example/nf.pdf' },
      }),
    )
    const { onChanged } = renderPanel({
      id: 's1',
      status: 'PENDING_ATTACHMENT',
      attachment: { key: 'k', status: 'UNAVAILABLE', error: 'STORAGE_UNAVAILABLE' },
    })

    expect(screen.getByText('Não foi possível verificar o arquivo agora')).toBeInTheDocument()
    expect(screen.queryByText('Arquivo não encontrado')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ver nf/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /enviar para análise/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /tentar novamente/i }))
    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledWith('s1'))
    expect(onChanged).toHaveBeenCalledWith(
      expect.objectContaining({ attachment: expect.objectContaining({ status: 'PRESENT' }) }),
    )
  })

  it('sem o arquivo no bucket não oferece "Enviar para análise"', () => {
    renderPanel({
      id: 's1',
      status: 'PENDING_ATTACHMENT',
      attachment: { key: 'k', present: false },
    })

    expect(screen.queryByRole('button', { name: /enviar para análise/i })).not.toBeInTheDocument()
  })

  it('"Ver NF" abre a aba ainda no clique e só depois aponta para a URL nova', async () => {
    const user = userEvent.setup()
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() }
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    let resolveDetail!: (value: StatementDetail) => void
    vi.mocked(getStatementDetail).mockReturnValue(
      new Promise((resolve) => {
        resolveDetail = resolve
      }),
    )
    renderPanel({
      id: 's1',
      status: 'SUBMITTED',
      attachment: { key: 'k', present: true },
    })

    await user.click(screen.getByRole('button', { name: /ver nf/i }))
    // Aberta antes da resposta: o bloqueador de pop-up só aceita no clique.
    expect(openSpy).toHaveBeenCalledWith('', '_blank')
    expect(tab.opener).toBeNull()

    resolveDetail(detail({ attachment: { key: 'k', present: true, url: 'https://s3.example/nf.pdf' } }))
    await waitFor(() => expect(tab.location.href).toBe('https://s3.example/nf.pdf'))
    expect(openSpy).toHaveBeenCalledTimes(1)
    openSpy.mockRestore()
  })

  it('canAttachFilesToGav sozinha libera enviar/substituir mas não excluir', () => {
    renderPanel(
      { id: 's1', status: 'SUBMITTED', attachment: { key: 'k', present: true } },
      { permissions: ['canAttachFilesToGav'] },
    )

    expect(screen.getByRole('button', { name: /substituir/i })).toBeInTheDocument()
    expect(screen.queryByLabelText('Excluir NF')).not.toBeInTheDocument()
  })

  it('o Tab continua preso no diálogo depois de Substituir trocar para o envio', async () => {
    const user = userEvent.setup()
    vi.mocked(removeStatementAttachment).mockResolvedValue(
      detail({ status: 'PENDING_ATTACHMENT', attachment: null }),
    )
    renderPanel({
      id: 's1',
      status: 'REJECTED',
      attachment: { key: 'k', present: true },
    })

    await user.click(screen.getByRole('button', { name: /substituir/i }))
    await user.click(screen.getByRole('button', { name: 'Excluir' }))
    const sendDialog = await screen.findByRole('dialog')

    // O modo trocou de `replace` para `send` sob o MESMO `dialogRef` — sem a
    // chave de `useFocusTrap`, o listener antigo ficaria preso ao `<div>` já
    // desmontado e o Tab escaparia para a tela de trás.
    for (let i = 0; i < 6; i += 1) {
      await user.tab()
      expect(sendDialog.contains(document.activeElement)).toBe(true)
    }
  })

  it('baixar um 403/404 avisa erro e não salva o XML de erro como PDF', async () => {
    const user = userEvent.setup()
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({ attachment: { key: 'k', present: true, url: 'https://s3.example/nf.pdf' } }),
    )
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('<Error/>', { status: 403 }))
    const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL')

    renderPanel({ id: 's1', status: 'SUBMITTED', attachment: { key: 'k', present: true } })

    await user.click(screen.getByRole('button', { name: /baixar/i }))

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith('https://s3.example/nf.pdf'))
    expect(notify.error).toHaveBeenCalledWith(
      'Falha ao baixar o arquivo',
      expect.any(String),
    )
    expect(createObjectURLSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
})

describe('openSendOnMount (atalho "Enviar NF" das janelas de fechamento, PP-68)', () => {
  function renderAutoSend(
    statement: StatementInvoicePanelStatement,
    permissions: string[] = ['canReviewStatements'],
  ) {
    const onAutoSendHandled = vi.fn()
    renderWithProviders(
      <StatementInvoicePanel
        statement={statement}
        onChanged={vi.fn()}
        openSendOnMount
        onAutoSendHandled={onAutoSendHandled}
      />,
      { user: paganaUser({ permissions }) },
    )
    return { onAutoSendHandled }
  }

  it('abre o envio já na montagem quando o extrato aguarda a NF', async () => {
    const { onAutoSendHandled } = renderAutoSend({
      id: 's1',
      status: 'PENDING_ATTACHMENT',
      attachment: null,
    })

    expect(screen.getByRole('heading', { name: 'Enviar Nota Fiscal' })).toBeInTheDocument()
    await waitFor(() => expect(onAutoSendHandled).toHaveBeenCalledTimes(1))
  })

  it('não abre quando o extrato já tem NF, mas avisa que tratou o pedido', async () => {
    const { onAutoSendHandled } = renderAutoSend({
      id: 's1',
      status: 'SUBMITTED',
      attachment: { key: 'k', present: true },
    })

    expect(screen.queryByRole('heading', { name: 'Enviar Nota Fiscal' })).not.toBeInTheDocument()
    await waitFor(() => expect(onAutoSendHandled).toHaveBeenCalledTimes(1))
  })

  it('não abre para quem não pode anexar', async () => {
    const { onAutoSendHandled } = renderAutoSend(
      { id: 's1', status: 'PENDING_ATTACHMENT', attachment: null },
      ['canViewPartnerStatementPage'],
    )

    expect(screen.queryByRole('heading', { name: 'Enviar Nota Fiscal' })).not.toBeInTheDocument()
    await waitFor(() => expect(onAutoSendHandled).toHaveBeenCalledTimes(1))
  })
})
