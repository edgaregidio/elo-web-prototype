import { apiRequest, createRequestUrl } from '../../../lib/api/api-client'
import { ApiError } from '../../../lib/api/api-error'
import { readSession } from '../../auth/storage/token-store'
import type { PageResult } from '../../../types/pagination.types'
import type {
  AccountEntry,
  AccountExportFormat,
  AccountExportParams,
  AccountSummary,
  CreateAccountAdjustmentInput,
  ListAccountEntriesParams,
} from '../types/account.types'

const accountPath = (establishmentId: string) => `/establishments/${establishmentId}/account`

/** Os filtros que a API entende, na ordem em que a listagem e o export os repetem. */
function filterParams(params: AccountExportParams): URLSearchParams {
  const search = new URLSearchParams()
  if (params.period) search.set('period', params.period)
  if (params.occurredAtFrom) search.set('occurredAtFrom', params.occurredAtFrom)
  if (params.occurredAtTo) search.set('occurredAtTo', params.occurredAtTo)
  if (params.kind) search.set('kind', params.kind)
  if (params.direction) search.set('direction', params.direction)
  if (params.sort) search.set('sort', params.sort)
  return search
}

/**
 * O saldo atual e o resumo de um período. Os valores vêm da API — nunca somados
 * a partir das linhas carregadas — e podem estar AUSENTES; ver `account.types.ts`.
 */
export function getAccountSummary(
  establishmentId: string,
  params: { period?: string } = {},
): Promise<AccountSummary> {
  const query = params.period ? `?period=${encodeURIComponent(params.period)}` : ''
  return apiRequest<AccountSummary>(`${accountPath(establishmentId)}${query}`)
}

/** Uma página de lançamentos, em ordem cronológica, cada um com o saldo após ela. */
export async function listAccountEntries(
  establishmentId: string,
  params: ListAccountEntriesParams = {},
): Promise<PageResult<AccountEntry>> {
  const search = filterParams(params)
  if (params.limit !== undefined) search.set('limit', String(params.limit))
  if (params.offset !== undefined) search.set('offset', String(params.offset))

  const query = search.toString()
  const response = await apiRequest<PageResult<AccountEntry>>(
    `${accountPath(establishmentId)}/entries${query ? `?${query}` : ''}`,
  )
  return response ?? { items: [], total: 0, limit: params.limit ?? 0, offset: 0 }
}

/**
 * Lança um ajuste manual. Responde 201 com a linha lançada, SEM o saldo dela — o
 * saldo é uma leitura, e a tela o relê em vez de somar no cliente.
 */
export function createAccountAdjustment(
  establishmentId: string,
  input: CreateAccountAdjustmentInput,
): Promise<AccountEntry> {
  return apiRequest<AccountEntry>(`${accountPath(establishmentId)}/entries`, {
    method: 'POST',
    body: input,
  })
}

/**
 * `GET /establishments/{id}/account/export` (PP-141): baixa a conta do MESMO
 * recorte que a listagem lê para os mesmos filtros — nunca reconstrua o arquivo no
 * cliente a partir das linhas carregadas, porque o saldo de cada linha só existe
 * com o saldo de abertura do período inteiro, e o arquivo tem de bater com a tela.
 *
 * `params` aceita os filtros da listagem sem `limit`/`offset`: o export não pagina.
 */
export async function downloadAccountExport(
  establishmentId: string,
  format: AccountExportFormat,
  params: AccountExportParams = {},
  filename?: string,
): Promise<void> {
  const search = filterParams(params)
  search.set('format', format)

  const { tokens } = readSession()
  const accept =
    format === 'pdf'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

  const response = await fetch(
    createRequestUrl(`${accountPath(establishmentId)}/export?${search.toString()}`),
    {
      headers: {
        Accept: accept,
        ...(tokens?.accessToken && { Authorization: `Bearer ${tokens.accessToken}` }),
      },
    },
  )

  if (!response.ok) {
    let body: unknown
    try {
      body = await response.json()
    } catch {
      // Corpo de erro não garantido em JSON (uma página de erro de proxy, por exemplo).
    }
    // `ApiError`, nunca um `Error` nu, e a tradução NÃO acontece aqui: a camada de
    // API carrega `status` e `code`, e quem escolhe a frase é a tela.
    throw new ApiError({
      message: `A API respondeu com status ${response.status} ao gerar o export da conta`,
      status: response.status,
      responseBody: body,
    })
  }

  const blob = await response.blob()
  const url = window.URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename || `conta-${establishmentId.slice(0, 8)}.${format}`
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Revoga no próximo tick: revogar no mesmo tick do click() corre risco de
  // invalidar a blob URL antes do navegador terminar de iniciar o download
  // (principalmente no Firefox).
  setTimeout(() => window.URL.revokeObjectURL(url), 0)
}
