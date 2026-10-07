import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'
import type { Role } from '../../roles/types/role.types'

export interface User {
  id: string
  login: string
  name: string | null
  email: string | null
  phone?: string | null
  avatarKey?: string | null
  roleId?: string
  role: string | Role
  permissions: string[]
  establishmentId: string | null
  establishment?: {
    id: string
    name: string
    city?: string
  } | null
  pagana?: boolean
  appAccessEnabled?: boolean
  active: boolean
  /** O administrador exigiu senha nova no próximo login (PP-41). */
  mustChangePassword?: boolean
  /** Até quando vale a senha temporária gerada pelo administrador; null sem uma (PP-42). */
  temporaryPasswordExpiresAt?: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateUserInput {
  login: string
  password: string
  roleId: string
  name?: string | null
  email?: string | null
  phone?: string | null
  establishmentId?: string | null
  pagana?: boolean
  /** Marca a senha acima como temporária já na criação (PP-204). Opcional. */
  temporaryPassword?: boolean
  appAccessEnabled?: boolean
}

export interface UpdateUserInput {
  appAccessEnabled?: boolean
  login?: string
  password?: string
  roleId?: string
  name?: string | null
  email?: string | null
  phone?: string | null
  establishmentId?: string | null
  pagana?: boolean
  active?: boolean
  /**
   * Concorrência otimista (PP-240): o `updatedAt` lido num `GET` anterior.
   * Ausente pula a checagem no backend. Presente e desatualizado responde
   * 409 `USER_VERSION_CONFLICT`.
   */
  updatedAt?: string
}

export interface TemporaryPasswordResponse {
  temporaryPassword: string
  expiresAt: string
}

export interface PasswordGeneratorResponse {
  password: string
  /** Mínimo vigente da senha temporária (backend novo; pode faltar). */
  minLength?: number
}

export interface PermissionGrant {
  /** Older API releases omit the grant id and channel metadata. */
  id?: string
  permission: PermissionFlag
  channel?: 'web' | 'app' | 'both'
  effective?: boolean
  expiresAt: string | null
  grantedVia: string | null
  grantedBy: string | null
}
