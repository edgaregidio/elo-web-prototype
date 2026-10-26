import { apiRequest } from '../../../lib/api/api-client'
import type { AuthLock } from '../../auth/storage/token-store'
import type { PageResult } from '../../../types/pagination.types'
import type {
  ConvertUserInput,
  CreateUserInput,
  PasswordGeneratorResponse,
  TemporaryPasswordResponse,
  UpdateUserInput,
  User,
} from '../types/user.types'

/** PP-294. `temporary`: senha temporária ainda não vencida. `required`: troca exigida sem uma. */
export type PasswordStatusFilter = 'temporary' | 'required'

export interface ListUsersParams {
  role?: string
  establishment?: string
  active?: boolean
  pagana?: boolean
  passwordStatus?: PasswordStatusFilter
  search?: string
  sort?: string
  limit?: number
  offset?: number
}

export async function listUsers(params: ListUsersParams = {}): Promise<PageResult<User>> {
  const searchParams = new URLSearchParams()
  if (params.role) searchParams.set('role', params.role)
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.active !== undefined) searchParams.set('active', String(params.active))
  if (params.pagana !== undefined) searchParams.set('pagana', String(params.pagana))
  if (params.passwordStatus) searchParams.set('passwordStatus', params.passwordStatus)
  if (params.search) searchParams.set('search', params.search)
  if (params.sort) searchParams.set('sort', params.sort)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<User> | User[]>(
    `/users${queryStr ? `?${queryStr}` : ''}`,
    { op: 'user.list' },
  )

  if (!response) {
    return {
      items: [],
      total: 0,
      limit: params.limit ?? 50,
      offset: params.offset ?? 0,
    }
  }

  if (Array.isArray(response)) {
    return {
      items: response,
      total: response.length,
      limit: params.limit ?? response.length,
      offset: params.offset ?? 0,
    }
  }

  return {
    items: response.items ?? [],
    total: response.total ?? 0,
    limit: response.limit ?? params.limit ?? 50,
    offset: response.offset ?? params.offset ?? 0,
  }
}

export function getUser(id: string): Promise<User> {
  return apiRequest<User>(`/users/${id}`, { op: 'user.get' })
}

export function createUser(input: CreateUserInput): Promise<User> {
  return apiRequest<User>('/users', {
    op: 'user.create',
    method: 'POST',
    body: input,
  })
}

/**
 * `lock`: a trava de credencial que o chamador já segura — a edição da
 * própria conta (`writeOwnAccount`), que pode revogar a sessão; um 401 renova
 * inline, dentro dela.
 */
export function updateUser(id: string, input: UpdateUserInput, lock?: AuthLock): Promise<User> {
  return apiRequest<User>(`/users/${id}`, {
    op: 'user.update',
    method: 'PATCH',
    body: input,
    lock,
  })
}

/**
 * PP-378: troca o tipo da conta (GAV ⇄ parceiro) e o perfil, numa transação.
 * Encerra as sessões do usuário.
 */
export function convertUser(id: string, input: ConvertUserInput): Promise<User> {
  return apiRequest<User>(`/users/${id}/conversion`, {
    op: 'user.convert',
    method: 'POST',
    body: input,
  })
}

export function deactivateUser(id: string): Promise<User> {
  return apiRequest<User>(`/users/${id}`, {
    op: 'user.deactivate',
    method: 'DELETE',
  })
}

export function requirePasswordChange(id: string): Promise<void> {
  return apiRequest<void>(`/users/${id}/password-reset`, {
    op: 'user.requirePasswordChange',
    method: 'POST',
  })
}

/**
 * A resposta é a ÚNICA vez que a senha existe em claro. Quem chama guarda só
 * em estado local de componente — nunca em React Query, storage ou log.
 */
export function issueTemporaryPassword(id: string): Promise<TemporaryPasswordResponse> {
  return apiRequest<TemporaryPasswordResponse>(`/users/${id}/temporary-password`, {
    op: 'user.issueTemporaryPassword',
    method: 'POST',
  })
}

/**
 * Gera uma senha candidata para preencher o campo na criação (PP-204).
 * Sem estado: nada é salvo, e cada chamada devolve uma senha diferente.
 * Rota `GET /password-generator` (antes `/users/password-generator`; o
 * backend sobe antes desta tela).
 */
export function generateCandidatePassword(): Promise<PasswordGeneratorResponse> {
  // `no-store`: credencial em claro — nenhum cache HTTP do navegador pode
  // guardá-la nem devolvê-la de novo (a API também manda `no-store`).
  return apiRequest<PasswordGeneratorResponse>('/password-generator', {
    op: 'user.passwordGenerator',
    cache: 'no-store',
  })
}
