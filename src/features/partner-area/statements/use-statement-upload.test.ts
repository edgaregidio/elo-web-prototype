import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useStatementUpload } from './use-statement-upload'
import { presignUpload, uploadFileToPresignedUrl } from '../../uploads/api/uploads-api'
import {
  ATTACHMENT_EMPTY_MESSAGE,
  ATTACHMENT_SIZE_MESSAGE,
  ATTACHMENT_TYPE_MESSAGE,
  STATEMENT_ATTACHMENT_MAX_BYTES,
} from '../../uploads/statement-attachment'
import { attachStatementDocument, transitionStatement } from '../../statements/api/statements-api'
import type { StatementDetail } from '../../statements/types/statement.types'
import { httpError, uploadError } from '../../../lib/errors'
import { queryKeys } from '../../../lib/query/query-keys'

vi.mock('../../uploads/api/uploads-api', () => ({
  presignUpload: vi.fn(),
  uploadFileToPresignedUrl: vi.fn(),
}))
vi.mock('../../statements/api/statements-api', () => ({
  attachStatementDocument: vi.fn(),
  transitionStatement: vi.fn(),
}))
vi.mock('../../../components/@core/CustomToast', () => ({ notify: { success: vi.fn() } }))

const submitted = { id: 's1', status: 'SUBMITTED' } as StatementDetail
const pdf = () => new File([new Uint8Array(1000)], 'nf.pdf', { type: 'application/pdf' })
const TECHNICAL = /\b(PUT|presign|storage|ApiError|stack|statement\.|upload\.)\b|\b[45]\d\d\b/

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children)
  const hook = renderHook(() => useStatementUpload('s1'), { wrapper })
  return { client, ...hook }
}

function noCalls() {
  expect(presignUpload).not.toHaveBeenCalled()
  expect(uploadFileToPresignedUrl).not.toHaveBeenCalled()
  expect(attachStatementDocument).not.toHaveBeenCalled()
  expect(transitionStatement).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(presignUpload).mockResolvedValue({ key: 'k1', url: 'https://s/u', expiresAt: 'x' })
  vi.mocked(uploadFileToPresignedUrl).mockResolvedValue(undefined)
  vi.mocked(attachStatementDocument).mockResolvedValue({ id: 's1' } as StatementDetail)
  vi.mocked(transitionStatement).mockResolvedValue(submitted)
})

describe('useStatementUpload', () => {
  it('sucesso: presign → PUT → attach → SUBMIT, nessa ordem, e grava o detalhe no cache', async () => {
    const order: string[] = []
    vi.mocked(presignUpload).mockImplementation(async () => {
      order.push('presign')
      return { key: 'k1', url: 'https://s/u', expiresAt: 'x' }
    })
    vi.mocked(uploadFileToPresignedUrl).mockImplementation(async () => {
      order.push('put')
    })
    vi.mocked(attachStatementDocument).mockImplementation(async () => {
      order.push('attach')
      return { id: 's1' } as StatementDetail
    })
    vi.mocked(transitionStatement).mockImplementation(async () => {
      order.push('submit')
      return submitted
    })
    const { result, client } = setup()
    const file = pdf()

    act(() => result.current.upload(file))
    await waitFor(() =>
      expect(client.getQueryData(queryKeys.statements.detail('s1'))).toBe(submitted),
    )

    expect(order).toEqual(['presign', 'put', 'attach', 'submit'])
    expect(presignUpload).toHaveBeenCalledWith({
      kind: 'STATEMENT_ATTACHMENT',
      contentType: 'application/pdf',
      sizeBytes: 1000,
      statementId: 's1',
    })
    expect(uploadFileToPresignedUrl).toHaveBeenCalledWith('https://s/u', file, {
      contentType: 'application/pdf',
      onProgress: expect.any(Function),
    })
    expect(attachStatementDocument).toHaveBeenCalledWith('s1', { key: 'k1' })
    expect(transitionStatement).toHaveBeenCalledWith('s1', { action: 'SUBMIT' })
    await waitFor(() => expect(result.current.stage).toBe('idle'))
    expect(result.current.attachedPending).toBe(false)
  })

  it('invalida as listas de extrato mas não refaz o detalhe que acabou de gravar', async () => {
    const { result, client } = setup()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    act(() => result.current.upload(pdf()))
    await waitFor(() => expect(invalidate).toHaveBeenCalled())
    const { queryKey, predicate } = invalidate.mock.calls[0][0] as unknown as {
      queryKey: unknown[]
      predicate: (q: { queryKey: unknown[] }) => boolean
    }
    expect(queryKey).toEqual(queryKeys.statements.all)
    expect(predicate({ queryKey: queryKeys.statements.detail('s1') as unknown as unknown[] })).toBe(
      false,
    )
    expect(predicate({ queryKey: queryKeys.statements.detail('s2') as unknown as unknown[] })).toBe(
      true,
    )
    expect(predicate({ queryKey: queryKeys.statements.list({}) as unknown as unknown[] })).toBe(
      true,
    )
  })

  it('o estado passa por cada etapa e o progresso avança', async () => {
    let finishPut!: () => void
    vi.mocked(uploadFileToPresignedUrl).mockImplementation(
      (_url, _file, options) =>
        new Promise<void>((resolve) => {
          options?.onProgress?.(40)
          finishPut = () => {
            options?.onProgress?.(100)
            resolve()
          }
        }),
    )
    const { result } = setup()
    act(() => result.current.upload(pdf()))

    await waitFor(() => expect(result.current.stage).toBe('uploading'))
    expect(result.current.progress).toBe(40)
    expect(result.current.isPending).toBe(true)

    act(() => finishPut())
    await waitFor(() => expect(result.current.progress).toBe(100))
    await waitFor(() => expect(result.current.stage).toBe('idle'))
  })

  it('tipo inválido, vazio e > 10 MiB são recusados sem nenhuma chamada', () => {
    const { result } = setup()
    act(() => result.current.upload(new File(['x'], 'a.gif', { type: 'image/gif' })))
    expect(result.current.error).toBe(ATTACHMENT_TYPE_MESSAGE)
    act(() => result.current.upload(new File([], 'a.pdf', { type: 'application/pdf' })))
    expect(result.current.error).toBe(ATTACHMENT_EMPTY_MESSAGE)
    act(() =>
      result.current.upload(
        new File([new Uint8Array(STATEMENT_ATTACHMENT_MAX_BYTES + 1)], 'a.pdf', {
          type: 'application/pdf',
        }),
      ),
    )
    expect(result.current.error).toBe(ATTACHMENT_SIZE_MESSAGE)
    noCalls()
  })

  it.each([413, 422])('presign %i mostra a mensagem do dicionário e não segue', async (status) => {
    vi.mocked(presignUpload).mockRejectedValue(
      httpError('upload.presign', status, { technicalMessage: 'x' }),
    )
    const { result } = setup()
    act(() => result.current.upload(pdf()))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error).toBe(
      status === 413
        ? 'O arquivo é grande demais. Envie um arquivo menor.'
        : 'Formato de arquivo não aceito.',
    )
    expect(uploadFileToPresignedUrl).not.toHaveBeenCalled()
    expect(attachStatementDocument).not.toHaveBeenCalled()
    expect(result.current.error).not.toMatch(TECHNICAL)
  })

  it.each([
    ['erro de rede', uploadError('upload.put', { technicalMessage: 'Failed to fetch' })],
    ['403', uploadError('upload.put', { technicalMessage: 'PUT 403', status: 403 })],
  ])('PUT com %s mostra a mensagem de upload e não anexa', async (_name, failure) => {
    vi.mocked(uploadFileToPresignedUrl).mockRejectedValue(failure)
    const { result } = setup()
    act(() => result.current.upload(pdf()))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error).toBe(
      'Não foi possível enviar o arquivo. Verifique sua conexão e tente de novo.',
    )
    expect(attachStatementDocument).not.toHaveBeenCalled()
    expect(transitionStatement).not.toHaveBeenCalled()
    expect(result.current.error).not.toMatch(TECHNICAL)
  })

  it('attach 409 mostra a mensagem do dicionário e não faz SUBMIT', async () => {
    vi.mocked(attachStatementDocument).mockRejectedValue(
      httpError('statement.attach', 409, { technicalMessage: 'x' }),
    )
    const { result } = setup()
    act(() => result.current.upload(pdf()))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error).toBe('Este extrato não aceita mais anexos na situação atual.')
    expect(transitionStatement).not.toHaveBeenCalled()
    expect(result.current.attachedPending).toBe(false)
  })

  it('SUBMIT 409 após o attach: erro do código, anexo pendente, detalhe refeito; repetir só o SUBMIT', async () => {
    vi.mocked(transitionStatement).mockRejectedValueOnce(
      httpError('statement.transition', 409, {
        technicalMessage: 'x',
        code: 'STATEMENT_ILLEGAL_TRANSITION',
      }),
    )
    const { result, client } = setup()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    act(() => result.current.upload(pdf()))

    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error).toMatch(/não é permitida na situação atual do extrato/)
    expect(result.current.attachedPending).toBe(true)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.statements.detail('s1') })

    act(() => result.current.retrySubmit())
    await waitFor(() => expect(result.current.attachedPending).toBe(false))
    expect(presignUpload).toHaveBeenCalledTimes(1)
    expect(uploadFileToPresignedUrl).toHaveBeenCalledTimes(1)
    expect(attachStatementDocument).toHaveBeenCalledTimes(1)
    expect(transitionStatement).toHaveBeenCalledTimes(2)
    expect(result.current.error).toBeNull()
  })

  it('SUBMIT sem anexo (STATEMENT_ATTACHMENT_REQUIRED) usa a mensagem compartilhada', async () => {
    vi.mocked(transitionStatement).mockRejectedValue(
      httpError('statement.transition', 422, {
        technicalMessage: 'x',
        code: 'STATEMENT_ATTACHMENT_REQUIRED',
      }),
    )
    const { result } = setup()
    act(() => result.current.upload(pdf()))
    await waitFor(() =>
      expect(result.current.error).toBe('Anexe a nota fiscal antes de enviar o extrato.'),
    )
  })

  it('SUBMIT falho (5xx) após o attach também refaz o detalhe, para o anexo aparecer', async () => {
    vi.mocked(transitionStatement).mockRejectedValue(
      httpError('statement.transition', 500, { technicalMessage: 'x' }),
    )
    const { client, result } = setup()
    const spy = vi.spyOn(client, 'invalidateQueries')
    act(() => result.current.upload(pdf()))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(spy).toHaveBeenCalledWith({ queryKey: queryKeys.statements.detail('s1') })
  })

  it('clearError limpa a mensagem do envio anterior', async () => {
    vi.mocked(presignUpload).mockRejectedValue(
      httpError('upload.presign', 413, { technicalMessage: 'x' }),
    )
    const { result } = setup()
    act(() => result.current.upload(pdf()))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    act(() => result.current.clearError())
    expect(result.current.error).toBeNull()
  })
})
