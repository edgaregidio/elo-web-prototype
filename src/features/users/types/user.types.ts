import type { Role } from '../../roles/types/role.types'

export interface User {
  id: string
  login: string
  name: string | null
  email: string | null
  phone?: string | null
  appAccessEnabled?: boolean
  /** Not emitted by the API response; derive the id from the embedded role. */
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
  phone?: string | null
  appAccessEnabled?: boolean
  establishmentId?: string | null
}

export interface UpdateUserInput {
  login?: string
  password?: string
  roleId?: string
  name?: string | null
  email?: string | null
  phone?: string | null
  appAccessEnabled?: boolean
  establishmentId?: string | null
  active?: boolean
}

export interface PermissionGrant {
  id: string
  permission: string
  expiresAt: string | null
  grantedVia: string | null
  grantedBy: string | null
}
