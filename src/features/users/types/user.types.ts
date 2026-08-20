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
