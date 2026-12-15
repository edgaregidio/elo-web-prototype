import { createMockDatabase, type MockDatabase } from './data'
import { analyticsHandlers } from './handlers/analytics.handlers'
import { authHandlers } from './handlers/auth.handlers'
import { financeHandlers } from './handlers/finance.handlers'
import { structureHandlers } from './handlers/structure.handlers'
import { systemHandlers } from './handlers/system.handlers'
import type { MockHandler } from './handlers/types'
import { usersHandlers } from './handlers/users.handlers'
import { vouchersHandlers } from './handlers/vouchers.handlers'
import { extractBearerUserId } from './utils/jwt'
import { errorResponse } from './utils/response'

const HANDLERS: MockHandler[] = [
  authHandlers,
  usersHandlers,
  structureHandlers,
  vouchersHandlers,
  financeHandlers,
  analyticsHandlers,
  systemHandlers,
]

let dbInstance: MockDatabase | null = null

export function getMockDb(): MockDatabase {
  if (!dbInstance) {
    dbInstance = createMockDatabase()
  }
  return dbInstance
}

export function resetMockDb(): void {
  dbInstance = createMockDatabase()
}

export async function handleMockRequest(
  method: string,
  path: string,
  searchParams: URLSearchParams,
  headers: Headers,
  init?: RequestInit,
): Promise<Response> {
  const db = getMockDb()
  const currentUserId = extractBearerUserId(headers)
  const normalizedMethod = method.toUpperCase()
  const normalizedPath = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path

  for (const handler of HANDLERS) {
    const response = await handler({
      method: normalizedMethod,
      path: normalizedPath,
      searchParams,
      headers,
      init,
      db,
      currentUserId,
    })
    if (response) return response
  }

  console.warn(`[MOCK API] Rota não mapeada: ${normalizedMethod} ${normalizedPath}`)
  return errorResponse(404, `Endpoint mock não implementado: ${normalizedMethod} ${normalizedPath}`)
}
