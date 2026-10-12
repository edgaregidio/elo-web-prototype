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
  createdAt: string
  updatedAt: string
  /**
   * Concorrência otimista (PP-240): a versão da conta, devolvida de volta como
   * `version` no `PATCH /users/{id}`. Avança só num PATCH bem-sucedido desta
   * conta — ao contrário de `updatedAt`, uma concessão, um vínculo ou uma
   * troca de senha não a movem. Opcional enquanto a API sem o campo estiver no
   * ar: sem ele, o PATCH sai sem a precondição, como antes.
   */
  version?: number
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
   * Concorrência otimista (PP-240): a `version` lida num `GET` anterior.
   * Ausente pula a checagem no backend. Presente e desatualizada responde
   * 409 `USER_VERSION_CONFLICT`. Nunca `null` (a API responde 400).
   */
  version?: number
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
