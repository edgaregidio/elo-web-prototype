import type { PermissionProfile } from '../../features/profiles/types/profile.types'
import type { TeamMember } from '../../features/team/types/team.types'
import type { GrantRequest } from '../../features/users/api/grant-requests-api'
import type { PermissionGrant, User } from '../../features/users/types/user.types'
import { API_PERMISSION_CATALOG } from '../../test/permission-catalog.fixture'
import { daysFromNowIso } from '../data/dates'
import {
  matchesSearch,
  paginate,
  parseBooleanParam,
  sortItems,
} from '../utils/pagination'
import { errorResponse, jsonResponse, noContentResponse, parseJsonBody } from '../utils/response'
import type { MockHandler } from './types'

function toTeamMember(u: User): TeamMember {
  const profileName = typeof u.role === 'string' ? u.role : u.role.name
  const profileLabel =
    typeof u.role === 'string' ? u.role : (u.role.label ?? u.role.name)
  return {
    id: u.id,
    name: u.name,
    login: u.login,
    email: u.email,
    pendingEmail: u.pendingEmail ?? null,
    emailVerified: u.emailVerified ?? true,
    emailVerifiedAt: u.emailVerifiedAt ?? null,
    phone: u.phone ?? null,
    profile: { name: profileName, label: profileLabel },
    active: u.active,
    appAccessEnabled: Boolean(u.appAccessEnabled),
  }
}

export const usersHandlers: MockHandler = async ({
  method,
  path,
  searchParams,
  init,
  db,
  currentUserId,
}) => {
  // Password generator
  if (method === 'GET' && path === '/password-generator') {
    return jsonResponse({ password: `Gav@${Math.floor(100000 + Math.random() * 900000)}!`, minLength: 10 })
  }

  // Profiles
  if (method === 'GET' && path === '/profiles') {
    const withCounts = db.profiles.map((p) => ({
      ...p,
      userCount: db.users.filter((u) => u.roleId === p.id).length,
    }))
    return jsonResponse(withCounts)
  }
  if (method === 'POST' && path === '/profiles') {
    const body = await parseJsonBody<Omit<PermissionProfile, 'id' | 'immutable'>>(init)
    const created: PermissionProfile = {
      id: `prof-${++db.nextId}`,
      name: body.name,
      label: body.label,
      description: body.description,
      kind: body.kind,
      immutable: false,
      permissions: body.permissions ?? [],
      restricted: false,
      userCount: 0,
    }
    db.profiles.push(created)
    return jsonResponse(created, 201)
  }
  const profileArchiveMatch = path.match(/^\/profiles\/([^/]+)\/archive$/)
  if (method === 'POST' && profileArchiveMatch) {
    const id = decodeURIComponent(profileArchiveMatch[1])
    db.profiles = db.profiles.filter((p) => p.id !== id)
    return noContentResponse()
  }
  const profileMatch = path.match(/^\/profiles\/([^/]+)$/)
  if (profileMatch) {
    const id = decodeURIComponent(profileMatch[1])
    const profile = db.profiles.find((p) => p.id === id)
    if (!profile) return errorResponse(404, 'Perfil não encontrado')
    if (method === 'GET') return jsonResponse(profile)
    if (method === 'PATCH') {
      const body = await parseJsonBody<{
        label?: string
        description?: string
        permissions?: string[]
      }>(init)
      if (body.label !== undefined) profile.label = body.label
      if (body.description !== undefined) profile.description = body.description
      if (body.permissions !== undefined) profile.permissions = body.permissions
      return jsonResponse({ ...profile, affectedUsers: profile.userCount ?? 0 })
    }
  }

  // Grant requests
  if (method === 'GET' && path === '/grant-requests') {
    const status = searchParams.get('status')
    const filtered = status
      ? db.grantRequests.filter((r) => r.status === status)
      : db.grantRequests
    return jsonResponse(paginate(filtered, searchParams, 100))
  }
  const grActionMatch = path.match(/^\/grant-requests\/([^/]+)\/(approve|reject|cancel)$/)
  if (method === 'POST' && grActionMatch) {
    const id = decodeURIComponent(grActionMatch[1])
    const action = grActionMatch[2]
    const req = db.grantRequests.find((r) => r.id === id)
    if (!req) return errorResponse(404, 'Solicitação não encontrada')
    const body = await parseJsonBody<{ note?: string }>(init)
    req.status = action === 'approve' ? 'APPROVED' : action === 'reject' ? 'REJECTED' : 'CANCELLED'
    req.decidedBy = currentUserId ?? 'usr-admin-01'
    req.decidedAt = new Date().toISOString()
    req.decisionNote = body.note ?? null
    return jsonResponse(req)
  }

  // Users list & create
  if (method === 'GET' && path === '/users') {
    const search = searchParams.get('search')
    const role = searchParams.get('role')
    const establishment = searchParams.get('establishment')
    const active = parseBooleanParam(searchParams.get('active'))
    const pagana = parseBooleanParam(searchParams.get('pagana'))
    const passwordStatus = searchParams.get('passwordStatus')

    let items = db.users.filter((u) => {
      if (!matchesSearch(search, [u.name, u.email, u.login, u.establishment?.name])) return false
      if (role) {
        const rName = typeof u.role === 'string' ? u.role : u.role.name
        if (u.roleId !== role && rName !== role) return false
      }
      if (establishment && u.establishmentId !== establishment) return false
      if (active !== null && u.active !== active) return false
      if (pagana !== null && Boolean(u.pagana) !== pagana) return false
      if (passwordStatus === 'required' && !u.mustChangePassword) return false
      if (passwordStatus === 'temporary' && !u.temporaryPasswordExpiresAt) return false
      return true
    })

    items = sortItems(items, searchParams.get('sort'), {
      name: (u) => u.name ?? u.login,
      email: (u) => u.email ?? u.login,
      createdAt: (u) => u.createdAt,
      active: (u) => u.active,
    })

    return jsonResponse(paginate(items, searchParams))
  }

  if (method === 'POST' && path === '/users') {
    const body = await parseJsonBody<{
      email: string
      name?: string | null
      phone?: string | null
      roleId: string
      establishmentId?: string | null
      pagana?: boolean
      temporaryPassword?: boolean
      appAccessEnabled?: boolean
    }>(init)
    const profile = db.profiles.find((p) => p.id === body.roleId) ?? db.profiles[0]
    const est = body.establishmentId
      ? db.establishments.find((e) => e.id === body.establishmentId) ?? null
      : null
    const now = new Date().toISOString()
    const created: User = {
      id: `usr-${++db.nextId}`,
      login: body.email,
      name: body.name ?? null,
      email: body.email,
      pendingEmail: null,
      phone: body.phone ?? null,
      avatarKey: null,
      roleId: profile.id,
      role: {
        id: profile.id,
        name: profile.name,
        label: profile.label,
        description: profile.description,
        permissions: profile.permissions,
      },
      permissions: profile.permissions ?? [],
      additionalPermissions: [],
      establishmentId: est?.id ?? null,
      establishment: est ? { id: est.id, name: est.name, city: est.city } : null,
      pagana: Boolean(body.pagana),
      appAccessEnabled: body.appAccessEnabled ?? false,
      active: true,
      mustChangePassword: Boolean(body.temporaryPassword),
      temporaryPasswordExpiresAt: body.temporaryPassword ? daysFromNowIso(1) : null,
      emailVerified: false,
      emailVerifiedAt: null,
      createdAt: now,
      updatedAt: now,
      version: 1,
    }
    db.users.unshift(created)
    return jsonResponse(created, 201)
  }

  // User sub-resources
  const userMembershipMatch = path.match(/^\/users\/([^/]+)\/memberships(?:\/([^/]+))?$/)
  if (userMembershipMatch) {
    const userId = decodeURIComponent(userMembershipMatch[1])
    const companyId = userMembershipMatch[2] ? decodeURIComponent(userMembershipMatch[2]) : null
    if (method === 'GET' && !companyId) {
      return jsonResponse(paginate(db.userMemberships[userId] ?? [], searchParams, 100))
    }
    if (method === 'PUT' && companyId) {
      const body = await parseJsonBody<{ unitIds?: string[] }>(init)
      const list = db.userMemberships[userId] ?? []
      const comp = db.companies.find((c) => c.id === companyId)
      const unitIds = body.unitIds ?? []
      const existing = list.find((m) => m.companyId === companyId)
      if (existing) {
        existing.unitIds = unitIds
        existing.allUnits = unitIds.length === 0
      } else {
        list.push({
          companyId,
          companyName: comp?.name ?? companyId,
          allUnits: unitIds.length === 0,
          unitIds,
          active: true,
        })
      }
      db.userMemberships[userId] = list
      return jsonResponse({ ok: true })
    }
    if (method === 'DELETE' && companyId) {
      db.userMemberships[userId] = (db.userMemberships[userId] ?? []).filter(
        (m) => m.companyId !== companyId,
      )
      return noContentResponse()
    }
  }

  const userCitiesMatch = path.match(/^\/users\/([^/]+)\/cities$/)
  if (userCitiesMatch) {
    const userId = decodeURIComponent(userCitiesMatch[1])
    if (method === 'GET') {
      const ids = db.userCities[userId] ?? []
      const cities = db.cities.filter((c) => ids.includes(c.id))
      return jsonResponse(paginate(cities, searchParams, 100))
    }
    if (method === 'PUT') {
      const body = await parseJsonBody<{ cityIds?: string[] }>(init)
      db.userCities[userId] = body.cityIds ?? []
      return jsonResponse({ ok: true })
    }
  }

  const userGrantsMatch = path.match(/^\/users\/([^/]+)\/grants(?:\/([^/]+))?$/)
  if (userGrantsMatch) {
    const userId = decodeURIComponent(userGrantsMatch[1])
    const permission = userGrantsMatch[2] ? decodeURIComponent(userGrantsMatch[2]) : null
    const targetUser = db.users.find((u) => u.id === userId)
    const targetProfile = targetUser
      ? db.profiles.find((p) => p.id === targetUser.roleId)
      : undefined
    const profilePermSet = new Set(targetProfile?.permissions ?? [])

    if (method === 'GET' && !permission) {
      const status = searchParams.get('status')
      const createdFrom = searchParams.get('createdFrom')
      const createdTo = searchParams.get('createdTo')
      const fromMs = createdFrom ? Date.parse(createdFrom) : NaN
      const toMs = createdTo ? Date.parse(createdTo) : NaN
      const list = (db.userGrants[userId] ?? [])
        .filter((g) => {
          if (status && g.status !== status) return false
          const createdMs = g.createdAt ? Date.parse(g.createdAt) : NaN
          if (!Number.isNaN(fromMs) && (Number.isNaN(createdMs) || createdMs < fromMs)) return false
          if (!Number.isNaN(toMs) && (Number.isNaN(createdMs) || createdMs >= toMs)) return false
          return true
        })
        .map((g) => ({
          ...g,
          coveredByProfile: g.coveredByProfile || profilePermSet.has(g.permission),
        }))
      return jsonResponse(paginate(list, searchParams, 50))
    }
    if (method === 'POST' && !permission) {
      const body = await parseJsonBody<{ permissions?: string[]; expiresAt?: string }>(init)
      const now = new Date().toISOString()
      const caller = db.users.find((u) => u.id === currentUserId)
      const callerName = caller?.name ?? 'Edgar Silva (Admin GAV)'
      const created: PermissionGrant[] = (body.permissions ?? []).map((perm) => {
        const def = API_PERMISSION_CATALOG.find((p) => p.name === perm)
        return {
          id: `grant-${++db.nextId}`,
          permission: perm,
          channel: def?.channel ?? 'web',
          effective: true,
          expiresAt: body.expiresAt ?? null,
          grantedVia: 'manual',
          grantedBy: currentUserId ?? 'usr-admin-01',
          grantedByName: callerName,
          createdAt: now,
          status: 'ACTIVE',
          revokedAt: null,
          revokedBy: null,
          origin: { kind: 'manual' },
          coveredByProfile: profilePermSet.has(perm),
        }
      })
      db.userGrants[userId] = [...created, ...(db.userGrants[userId] ?? [])]
      if (targetUser) {
        const activePerms = new Set(
          db.userGrants[userId].filter((g) => g.status === 'ACTIVE').map((g) => g.permission),
        )
        targetUser.additionalPermissions = [...activePerms]
      }
      return jsonResponse(created, 201)
    }
    if (method === 'DELETE' && permission) {
      const list = db.userGrants[userId] ?? []
      let found = false
      for (const g of list) {
        if (g.permission === permission && (g.status === 'ACTIVE' || g.status === 'EXPIRED')) {
          g.status = 'REVOKED'
          g.revokedAt = new Date().toISOString()
          g.revokedBy = currentUserId ?? 'usr-admin-01'
          g.effective = false
          found = true
        }
      }
      if (!found) return errorResponse(404, 'Concessão não encontrada')
      if (targetUser) {
        targetUser.additionalPermissions = list
          .filter((g) => g.status === 'ACTIVE')
          .map((g) => g.permission)
      }
      return noContentResponse()
    }
  }

  const userGrantReqMatch = path.match(/^\/users\/([^/]+)\/grant-requests$/)
  if (method === 'POST' && userGrantReqMatch) {
    const userId = decodeURIComponent(userGrantReqMatch[1])
    const body = await parseJsonBody<{
      permissions: string[]
      expiresAt: string
      justification: string
    }>(init)
    const created: GrantRequest = {
      id: `greq-${++db.nextId}`,
      userId,
      permissions: body.permissions ?? [],
      expiresAt: body.expiresAt,
      justification: body.justification,
      requestedBy: currentUserId ?? 'usr-admin-01',
      status: 'PENDING',
      decidedBy: null,
      decidedAt: null,
      decisionNote: null,
    }
    db.grantRequests.unshift(created)
    return jsonResponse(created, 201)
  }

  const userActionMatch = path.match(
    /^\/users\/([^/]+)\/(conversion|password-reset|temporary-password)$/,
  )
  if (method === 'POST' && userActionMatch) {
    const userId = decodeURIComponent(userActionMatch[1])
    const action = userActionMatch[2]
    const user = db.users.find((u) => u.id === userId)
    if (!user) return errorResponse(404, 'Usuário não encontrado')
    if (action === 'password-reset') {
      user.mustChangePassword = true
      return noContentResponse()
    }
    if (action === 'temporary-password') {
      const expiresAt = daysFromNowIso(1)
      user.mustChangePassword = true
      user.temporaryPasswordExpiresAt = expiresAt
      return jsonResponse({
        temporaryPassword: `Tmp@${Math.floor(100000 + Math.random() * 900000)}`,
        expiresAt,
        expiresInSeconds: 86400,
      })
    }
    const body = await parseJsonBody<{
      establishmentId: string | null
      roleId: string
      appAccessEnabled?: boolean
    }>(init)
    const profile = db.profiles.find((p) => p.id === body.roleId) ?? db.profiles[0]
    const est = body.establishmentId
      ? db.establishments.find((e) => e.id === body.establishmentId) ?? null
      : null
    user.establishmentId = est?.id ?? null
    user.establishment = est ? { id: est.id, name: est.name, city: est.city } : null
    user.roleId = profile.id
    user.role = { id: profile.id, name: profile.name, label: profile.label }
    user.permissions = profile.permissions ?? []
    if (body.appAccessEnabled !== undefined) user.appAccessEnabled = body.appAccessEnabled
    user.updatedAt = new Date().toISOString()
    return jsonResponse(user)
  }

  const userMatch = path.match(/^\/users\/([^/]+)$/)
  if (userMatch) {
    const userId = decodeURIComponent(userMatch[1])
    const user = db.users.find((u) => u.id === userId)
    if (!user) return errorResponse(404, 'Usuário não encontrado')
    if (method === 'GET') return jsonResponse(user)
    if (method === 'PATCH') {
      const body = await parseJsonBody<Record<string, unknown>>(init)
      if (typeof body.name === 'string' || body.name === null) user.name = body.name
      if (typeof body.email === 'string') user.email = body.email
      if (typeof body.phone === 'string' || body.phone === null) user.phone = body.phone
      if (typeof body.active === 'boolean') user.active = body.active
      if (typeof body.pagana === 'boolean') user.pagana = body.pagana
      if (typeof body.appAccessEnabled === 'boolean') user.appAccessEnabled = body.appAccessEnabled
      if (body.cancelPendingEmail) user.pendingEmail = null
      if (typeof body.roleId === 'string') {
        const prof = db.profiles.find((p) => p.id === body.roleId)
        if (prof) {
          user.roleId = prof.id
          user.role = { id: prof.id, name: prof.name, label: prof.label }
          user.permissions = prof.permissions ?? []
        }
      }
      user.updatedAt = new Date().toISOString()
      user.version = (user.version ?? 1) + 1
      return jsonResponse(user)
    }
    if (method === 'DELETE') {
      user.active = false
      user.updatedAt = new Date().toISOString()
      return jsonResponse(user)
    }
  }

  // Partner team endpoints: /establishments/:establishmentId/users*
  const teamActionMatch = path.match(
    /^\/establishments\/([^/]+)\/users\/([^/]+)\/(password-reset|temporary-password)$/,
  )
  if (method === 'POST' && teamActionMatch) {
    const userId = decodeURIComponent(teamActionMatch[2])
    const action = teamActionMatch[3]
    const user = db.users.find((u) => u.id === userId)
    if (!user) return errorResponse(404, 'Operador não encontrado')
    if (action === 'password-reset') return noContentResponse()
    return jsonResponse({
      temporaryPassword: `Par@${Math.floor(100000 + Math.random() * 900000)}`,
      expiresAt: daysFromNowIso(1),
      expiresInSeconds: 86400,
    })
  }

  const teamMemberMatch = path.match(/^\/establishments\/([^/]+)\/users\/([^/]+)$/)
  if (teamMemberMatch) {
    const userId = decodeURIComponent(teamMemberMatch[2])
    const user = db.users.find((u) => u.id === userId)
    if (!user) return errorResponse(404, 'Operador não encontrado')
    if (method === 'GET') return jsonResponse(toTeamMember(user))
    if (method === 'PATCH') {
      const body = await parseJsonBody<{
        active?: boolean
        appAccessEnabled?: boolean
        email?: string
        cancelPendingEmail?: boolean
      }>(init)
      if (body.active !== undefined) user.active = body.active
      if (body.appAccessEnabled !== undefined) user.appAccessEnabled = body.appAccessEnabled
      if (body.email !== undefined) user.email = body.email
      if (body.cancelPendingEmail) user.pendingEmail = null
      user.updatedAt = new Date().toISOString()
      return jsonResponse(toTeamMember(user))
    }
  }

  const teamListMatch = path.match(/^\/establishments\/([^/]+)\/users$/)
  if (teamListMatch) {
    const establishmentId = decodeURIComponent(teamListMatch[1])
    if (method === 'GET') {
      const search = searchParams.get('search')
      const active = parseBooleanParam(searchParams.get('active'))
      const items = db.users
        .filter((u) => u.establishmentId === establishmentId)
        .filter((u) => {
          if (!matchesSearch(search, [u.name, u.email, u.login])) return false
          if (active !== null && u.active !== active) return false
          return true
        })
        .map(toTeamMember)
      return jsonResponse(paginate(items, searchParams))
    }
    if (method === 'POST') {
      const body = await parseJsonBody<{
        name: string
        email: string
        login?: string
        phone?: string
      }>(init)
      const est = db.establishments.find((e) => e.id === establishmentId)
      const prof =
        db.profiles.find((p) => p.id === 'prof-parceiro-operador') ?? db.profiles[0]
      const now = new Date().toISOString()
      const created: User = {
        id: `usr-${++db.nextId}`,
        login: body.login ?? body.email,
        name: body.name,
        email: body.email,
        phone: body.phone ?? null,
        roleId: prof.id,
        role: { id: prof.id, name: prof.name, label: prof.label },
        permissions: prof.permissions ?? [],
        additionalPermissions: [],
        establishmentId,
        establishment: est ? { id: est.id, name: est.name, city: est.city } : null,
        pagana: false,
        appAccessEnabled: true,
        active: true,
        emailVerified: false,
        createdAt: now,
        updatedAt: now,
        version: 1,
      }
      db.users.unshift(created)
      return jsonResponse(toTeamMember(created), 201)
    }
  }

  return null
}
