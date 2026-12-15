import type { MockDatabase } from '../data'

export interface MockRequestContext {
  method: string
  path: string
  searchParams: URLSearchParams
  headers: Headers
  init?: RequestInit
  db: MockDatabase
  currentUserId: string | null
}

export type MockHandler = (ctx: MockRequestContext) => Promise<Response | null> | Response | null
