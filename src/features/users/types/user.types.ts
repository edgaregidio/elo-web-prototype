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
  /**
   * Segundos inteiros restantes até a validade acima, já calculados pelo
   * servidor no instante da resposta (PP-243); null exatamente quando
   * `temporaryPasswordExpiresAt` é null. A tela cronometra localmente a
   * partir deste número em vez de comparar relógios.
   */
  temporaryPasswordExpiresInSeconds?: number | null
  /**
   * PP-247: o e-mail ATUAL foi confirmado pelo link? `false` também sem
   * e-mail. Opcional: uma API anterior à PP-247 não o devolve, e aí a tela
   * não indica nada.
   */
  emailVerified?: boolean
  /** Quando o e-mail atual foi confirmado; `null` sempre que `emailVerified` é `false`. */
  emailVerifiedAt?: string | null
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
}

export interface TemporaryPasswordResponse {
  temporaryPassword: string
  expiresAt: string
  /** Segundos inteiros até `expiresAt`, já calculados pelo servidor (PP-243). */
  expiresInSeconds: number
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
