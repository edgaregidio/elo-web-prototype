export interface LoginCredentials {
  login: string
  password: string
}

export interface RefreshTokenCredentials {
  refreshToken: string
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
}

export type UserRoleType = string | { id?: string; name: string } | null

export interface JWTPayload {
  sub: string
  tenant: string
  establishmentId: string | null
  permissions: string[]
  tokenVersion: number
  iat: number
  exp: number
  name?: string | null
  email?: string | null
  role?: UserRoleType
  login?: string | null
  pagana?: boolean
}

export interface User {
  id: string
  tenant: string
  establishmentId: string | null
  establishment?: {
    id: string
    name: string
  } | null
  permissions: string[]
  name?: string | null
  email?: string | null
  role?: UserRoleType
  login?: string | null
  pagana?: boolean
}

