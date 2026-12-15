import type { AccountEntry } from '../../features/account/types/account.types'
import type { AuditEntry } from '../../features/audit/api/audit-api'
import type { SecurityEvent } from '../../features/audit/api/security-events-api'
import type { Beneficiary } from '../../features/beneficiaries/types/beneficiary.types'
import type { Benefit } from '../../features/benefits/types/benefit.types'
import type { BusinessUnit, Company } from '../../features/companies/types/company.types'
import type { Establishment } from '../../features/establishments/types/establishment.types'
import type { ExceptionListItem } from '../../features/exceptions/api/exceptions-api'
import type {
  NotificationItem,
  NotificationPreference,
} from '../../features/notifications/types/notification.types'
import type { PermissionProfile } from '../../features/profiles/types/profile.types'
import type {
  StatementWindow,
  StatementWindowHistoryEntry,
} from '../../features/statement-windows/types/statement-window.types'
import type { StructurePendingItem } from '../../features/structure/types/structure.types'
import type { SyncConfigView } from '../../features/sync-config/types/sync-config.types'
import type { ReplayJob } from '../../features/sync-ops/types/sync-ops.types'
import type { SyncPolicyStatusResponse } from '../../features/sync-policy/types/sync-policy.types'
import type { GrantRequest } from '../../features/users/api/grant-requests-api'
import type { UserMembership } from '../../features/users/api/user-access-api'
import type { PermissionGrant, User } from '../../features/users/types/user.types'
import type { Voucher } from '../../features/vouchers/types/voucher.types'
import type { ListPreference } from '../../lib/list-preferences/list-preferences-api'
import { INITIAL_ACCOUNT_ENTRIES } from './account.data'
import { INITIAL_AUDIT_ENTRIES, INITIAL_SECURITY_EVENTS } from './audit.data'
import { INITIAL_BENEFICIARIES } from './beneficiaries.data'
import { INITIAL_BENEFITS } from './benefits.data'
import {
  INITIAL_CITIES,
  INITIAL_COMPANIES,
  INITIAL_STRUCTURE_PENDING,
  INITIAL_UNITS,
  type MockCity,
} from './companies.data'
import { INITIAL_ESTABLISHMENTS } from './establishments.data'
import { INITIAL_EXCEPTIONS } from './exceptions.data'
import {
  INITIAL_NOTIFICATIONS,
  INITIAL_NOTIFICATION_PREFERENCES,
} from './notifications.data'
import { INITIAL_PROFILES } from './profiles.data'
import {
  INITIAL_STATEMENTS,
  INITIAL_STATEMENT_WINDOWS,
  INITIAL_STATEMENT_WINDOW_HISTORY,
  type MockStatementRecord,
} from './statements.data'
import {
  INITIAL_REPLAY_JOBS,
  INITIAL_SYNC_CONFIG,
  INITIAL_SYNC_POLICY_STATUS,
} from './sync.data'
import {
  INITIAL_GRANT_REQUESTS,
  INITIAL_USERS,
  INITIAL_USER_CITIES,
  INITIAL_USER_GRANTS,
  INITIAL_USER_MEMBERSHIPS,
} from './users.data'
import { INITIAL_VOUCHERS } from './vouchers.data'

export interface MockDatabase {
  cities: MockCity[]
  companies: Company[]
  units: BusinessUnit[]
  structurePending: StructurePendingItem[]
  establishments: Establishment[]
  benefits: Benefit[]
  beneficiaries: Beneficiary[]
  profiles: PermissionProfile[]
  users: User[]
  userMemberships: Record<string, UserMembership[]>
  userCities: Record<string, string[]>
  userGrants: Record<string, PermissionGrant[]>
  grantRequests: GrantRequest[]
  vouchers: Voucher[]
  statements: MockStatementRecord[]
  statementWindows: StatementWindow[]
  statementWindowHistory: Record<string, StatementWindowHistoryEntry[]>
  accountEntries: Record<string, AccountEntry[]>
  exceptions: ExceptionListItem[]
  notifications: NotificationItem[]
  notificationPreferences: NotificationPreference[]
  auditEntries: AuditEntry[]
  securityEvents: SecurityEvent[]
  syncConfig: SyncConfigView
  syncPolicyStatus: SyncPolicyStatusResponse
  replayJobs: Record<string, ReplayJob>
  listPreferences: Record<string, ListPreference>
  uploadedFiles: Record<string, { contentType: string; size: number }>
  nextId: number
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function createMockDatabase(): MockDatabase {
  return {
    cities: deepClone(INITIAL_CITIES),
    companies: deepClone(INITIAL_COMPANIES),
    units: deepClone(INITIAL_UNITS),
    structurePending: deepClone(INITIAL_STRUCTURE_PENDING),
    establishments: deepClone(INITIAL_ESTABLISHMENTS),
    benefits: deepClone(INITIAL_BENEFITS),
    beneficiaries: deepClone(INITIAL_BENEFICIARIES),
    profiles: deepClone(INITIAL_PROFILES),
    users: deepClone(INITIAL_USERS),
    userMemberships: deepClone(INITIAL_USER_MEMBERSHIPS),
    userCities: deepClone(INITIAL_USER_CITIES),
    userGrants: deepClone(INITIAL_USER_GRANTS),
    grantRequests: deepClone(INITIAL_GRANT_REQUESTS),
    vouchers: deepClone(INITIAL_VOUCHERS),
    statements: deepClone(INITIAL_STATEMENTS),
    statementWindows: deepClone(INITIAL_STATEMENT_WINDOWS),
    statementWindowHistory: deepClone(INITIAL_STATEMENT_WINDOW_HISTORY),
    accountEntries: deepClone(INITIAL_ACCOUNT_ENTRIES),
    exceptions: deepClone(INITIAL_EXCEPTIONS),
    notifications: deepClone(INITIAL_NOTIFICATIONS),
    notificationPreferences: deepClone(INITIAL_NOTIFICATION_PREFERENCES),
    auditEntries: deepClone(INITIAL_AUDIT_ENTRIES),
    securityEvents: deepClone(INITIAL_SECURITY_EVENTS),
    syncConfig: deepClone(INITIAL_SYNC_CONFIG),
    syncPolicyStatus: deepClone(INITIAL_SYNC_POLICY_STATUS),
    replayJobs: deepClone(INITIAL_REPLAY_JOBS),
    listPreferences: {},
    uploadedFiles: {},
    nextId: 1000,
  }
}
