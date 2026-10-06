import type { Role } from '../../roles/types/role.types'

export interface User {
  id: string
  login: string
  name: string | null
  email: string | null
  roleId: string
  role: string | Role
  permissions: string[]
  establishmentId: string | null
  establishment?: {
    id: string
    name: string
    city?: string
  } | null
  pagana?: boolean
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
}

export interface CreateUserInput {
  login: string
  password: string
  roleId: string
  name?: string | null
  email?: string | null
  establishmentId?: string | null
  pagana?: boolean
  /** Marca a senha acima como temporária já na criação (PP-204). Opcional. */
  temporaryPassword?: boolean
}

export interface UpdateUserInput {
  login?: string
  password?: string
  roleId?: string
  name?: string | null
  email?: string | null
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
