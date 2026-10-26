import { apiRequest, downloadFile } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type {
  AttachStatementInput,
  BatchTransitionInput,
  BatchTransitionResult,
  ListStatementsParams,
  RemoveStatementAttachmentInput,
  StatementDetail,
  StatementListItem,
  StatementTotals,
  TransitionStatementInput,
} from '../types/statement.types'

export type ListStatementsResult = PageResult<StatementListItem> & { totals?: StatementTotals }

/**
 * Uma pagina de extratos.
 *
 * Devolvia `StatementListItem[]`, jogando fora o `total` que o backend ja
 * mandava — e como a antiga página do parceiro chamava sem `limit`, pegava
 * os 50 do padrao do servidor e truncava em silencio.
 */
export async function listStatements(
  params: ListStatementsParams = {},
): Promise<ListStatementsResult> {
  const searchParams = new URLSearchParams()
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.company) searchParams.set('company', params.company)
  for (const unit of [params.salesUnit ?? []].flat()) searchParams.append('salesUnit', unit)
  if (params.period) searchParams.set('period', params.period)
  if (params.periodFrom) searchParams.set('periodFrom', params.periodFrom)
  if (params.periodTo) searchParams.set('periodTo', params.periodTo)
  if (Array.isArray(params.status)) {
    for (const status of params.status) searchParams.append('status', status)
  } else if (params.status) {
    searchParams.set('status', params.status)
  }
  if (params.sort) searchParams.set('sort', params.sort)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))
  if (params.withTotals) searchParams.set('withTotals', 'true')

  const query = searchParams.toString()
  const response = await apiRequest<StatementListItem[] | ListStatementsResult>(
    `/statements${query ? `?${query}` : ''}`,
    { op: 'statement.list' },
  )

  if (Array.isArray(response)) {
    return { items: response, total: response.length, limit: params.limit ?? 0, offset: 0 }
  }
  return response ?? { items: [], total: 0, limit: params.limit ?? 0, offset: 0 }
}

export function getStatementDetail(id: string): Promise<StatementDetail> {
  return apiRequest<StatementDetail>(`/statements/${id}`, { op: 'statement.get' })
}

export function transitionStatement(
  id: string,
  input: TransitionStatementInput,
): Promise<StatementDetail> {
  return apiRequest<StatementDetail>(`/statements/${id}`, {
    op: 'statement.transition',
    method: 'PATCH',
    body: input,
  })
}

export function attachStatementDocument(
  id: string,
  input: AttachStatementInput,
): Promise<StatementDetail> {
  return apiRequest<StatementDetail>(`/statements/${id}/attachment`, {
    op: 'statement.attach',
    method: 'POST',
    body: input,
  })
}

/**
 * A lixeira da NF (PP-64/PP-67). Reverte `SUBMITTED`/`IN_REVIEW` para
 * `PENDING_ATTACHMENT`; em `PENDING_ATTACHMENT`/`REJECTED` só remove a chave.
 * Recusa 409 em `OPEN`/`CLOSED`/`APPROVED`/`PAID`.
 */
export function removeStatementAttachment(
  id: string,
  input?: RemoveStatementAttachmentInput,
): Promise<StatementDetail> {
  return apiRequest<StatementDetail>(`/statements/${id}/attachment`, {
    op: 'statement.removeAttachment',
    method: 'DELETE',
    body: input,
  })
}

/**
 * Move vários extratos numa chamada (PP-70).
 *
 * **Responde 200 mesmo quando todos os itens falharam**, e é por isso que o
 * retorno não é `void`: o lote não é uma transação, cada extrato tem o próprio
 * resultado, e um chamador que só olhasse o status HTTP concluiria que tudo deu
 * certo. Quem chama tem de ler `items`.
 *
 * As recusas que valem para a requisição inteira — sem permissão, rejeição sem
 * motivo, senha ausente, errada ou bloqueada — continuam sendo 4xx e chegam
 * como `ApiError`, porque aí nenhum extrato foi tocado.
 */
export function transitionStatementsBatch(
  input: BatchTransitionInput,
): Promise<BatchTransitionResult> {
  return apiRequest<BatchTransitionResult>('/statements/transitions', {
    op: 'statement.batchTransition',
    method: 'POST',
    body: input,
  })
}

export type StatementExportFormat = 'pdf' | 'xlsx'

const EXPORT_ACCEPT: Record<StatementExportFormat, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

/**
 * Baixa o extrato em PDF ou Excel (PP-283). O nome do arquivo vem do
 * `Content-Disposition` da API quando o navegador o entrega; senão vale
 * `fallbackFilename` (`extrato-<slug>-<AAAA-MM>.<fmt>`, o mesmo formato do
 * servidor). Erros chegam como `ApiError` — a tradução é da tela.
 */
export function exportStatement(
  id: string,
  format: StatementExportFormat,
  fallbackFilename: string,
): Promise<void> {
  return downloadFile(
    `/statements/${id}/export?format=${format}`,
    EXPORT_ACCEPT[format],
    fallbackFilename,
    { op: 'statement.export', filenameFromResponse: true },
  )
}
