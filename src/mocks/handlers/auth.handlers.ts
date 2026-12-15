import type { User as AuthUser } from '../../features/auth/types/auth.types'
import type { User as DomainUser } from '../../features/users/types/user.types'
import type { ListPreference } from '../../lib/list-preferences/list-preferences-api'
import {
  API_PERMISSION_CATALOG,
  API_PERMISSION_CATEGORIES,
} from '../../test/permission-catalog.fixture'
import type { MockDatabase } from '../data'
import { createMockJwt, decodeMockJwt } from '../utils/jwt'
import { errorResponse, jsonResponse, noContentResponse, parseJsonBody } from '../utils/response'
import type { MockHandler } from './types'

function issueTokensForUser(user: DomainUser) {
  const roleObj =
    typeof user.role === 'string'
      ? { name: user.role }
      : { id: user.role.id, name: user.role.name }
  const accessToken = createMockJwt({
    sub: user.id,
    tenant: 'gav-resorts',
    establishmentId: user.establishmentId ?? null,
    permissions: user.permissions,
    tokenVersion: user.version ?? 1,
    name: user.name,
    email: user.email,
    login: user.login,
    role: roleObj,
    pagana: Boolean(user.pagana),
  })
  const refreshToken = createMockJwt(
    {
      sub: user.id,
      tenant: 'gav-resorts',
      establishmentId: user.establishmentId ?? null,
      permissions: user.permissions,
      tokenVersion: user.version ?? 1,
    },
    60 * 60 * 24 * 30,
  )
  return { accessToken, refreshToken }
}

function toAuthMeUser(db: MockDatabase, user: DomainUser): AuthUser {
  const memberships = (db.userMemberships[user.id] ?? []).map((m) => ({
    company: { id: m.companyId, name: m.companyName },
    allUnits: m.allUnits,
    units: db.units
      .filter((u) => m.unitIds.includes(u.id))
      .map((u) => ({ id: u.id, name: u.name })),
  }))
  const cityIds = db.userCities[user.id] ?? []
  const cities = db.cities.filter((c) => cityIds.includes(c.id))
  const unreadCount = db.notifications.filter((n) => !n.readAt).length

  return {
    id: user.id,
    tenant: 'gav-resorts',
    establishmentId: user.establishmentId ?? null,
    establishment: user.establishment
      ? { id: user.establishment.id, name: user.establishment.name }
      : null,
    permissions: user.permissions,
    name: user.name,
    email: user.email,
    role:
      typeof user.role === 'string'
        ? user.role
        : { id: user.role.id, name: user.role.name },
    login: user.login,
    avatarUrl: user.avatarKey ? `/__mock-storage__/${user.avatarKey}` : null,
    phone: user.phone ?? null,
    pagana: Boolean(user.pagana),
    emailVerified: user.emailVerified ?? true,
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    emailVerificationEnabled: true,
    pendingEmail: user.pendingEmail ?? null,
    capabilities: { coupleWriteThrough: true },
    memberships,
    cities,
    notifications: { unreadCount },
  }
}

export const authHandlers: MockHandler = async ({ method, path, init, db, currentUserId }) => {
  if (method === 'POST' && path === '/auth/login') {
    const body = await parseJsonBody<{ login?: string; email?: string; password?: string }>(init)
    const loginInput = (body.login ?? body.email ?? '').trim().toLowerCase()
    if (!loginInput) {
      return errorResponse(401, 'Credenciais inválidas', 'INVALID_CREDENTIALS')
    }
    const matched =
      db.users.find(
        (u) =>
          u.email?.toLowerCase() === loginInput || u.login.toLowerCase() === loginInput,
      ) ?? db.users[0]
    return jsonResponse(issueTokensForUser(matched))
  }

  if (method === 'POST' && path === '/auth/refresh') {
    const body = await parseJsonBody<{ refreshToken?: string }>(init)
    const decoded = body.refreshToken ? decodeMockJwt(body.refreshToken) : null
    const user = db.users.find((u) => u.id === decoded?.sub) ?? db.users[0]
    return jsonResponse(issueTokensForUser(user))
  }

  if (method === 'POST' && path === '/auth/change-password') {
    const user = db.users.find((u) => u.id === currentUserId) ?? db.users[0]
    user.mustChangePassword = false
    return jsonResponse(issueTokensForUser(user))
  }

  if (method === 'POST' && path === '/auth/logout') {
    return noContentResponse()
  }

  if (method === 'GET' && path === '/auth/me') {
    const user = db.users.find((u) => u.id === currentUserId) ?? db.users[0]
    return jsonResponse(toAuthMeUser(db, user))
  }

  if (method === 'PATCH' && path === '/auth/me') {
    const user = db.users.find((u) => u.id === currentUserId) ?? db.users[0]
    const body = await parseJsonBody<{ avatarKey?: string | null; phone?: string | null }>(init)
    if ('avatarKey' in body) user.avatarKey = body.avatarKey ?? null
    if ('phone' in body) user.phone = body.phone ?? null
    user.updatedAt = new Date().toISOString()
    return jsonResponse(toAuthMeUser(db, user))
  }

  if (method === 'POST' && path === '/auth/password-reset/request') {
    return jsonResponse(
      { message: 'Se o e-mail existir, enviamos um link de redefinição (mock).', expiresInMinutes: 30 },
      202,
    )
  }

  if (method === 'POST' && path === '/auth/password-reset/confirm') {
    return noContentResponse()
  }

  if (method === 'POST' && path === '/auth/email-verification') {
    return jsonResponse(
      { message: 'Link de verificação enviado (mock).', expiresInHours: 24 },
      202,
    )
  }

  if (method === 'POST' && path === '/auth/email-verification/confirm') {
    const user = db.users.find((u) => u.id === currentUserId) ?? db.users[0]
    user.emailVerified = true
    user.emailVerifiedAt = new Date().toISOString()
    return noContentResponse()
  }

  if (method === 'GET' && path === '/permissions') {
    return jsonResponse(API_PERMISSION_CATALOG)
  }

  if (method === 'GET' && path === '/permissions/categories') {
    return jsonResponse(API_PERMISSION_CATEGORIES)
  }

  if (method === 'GET' && path === '/auth/me/list-preferences') {
    return jsonResponse(db.listPreferences)
  }

  const listPrefMatch = path.match(/^\/auth\/me\/list-preferences\/([^/]+)$/)
  if (listPrefMatch) {
    const listId = decodeURIComponent(listPrefMatch[1])
    if (method === 'PUT') {
      const body = await parseJsonBody<ListPreference>(init)
      db.listPreferences[listId] = body
      return jsonResponse(body)
    }
    if (method === 'DELETE') {
      delete db.listPreferences[listId]
      return noContentResponse()
    }
  }

  return null
}
