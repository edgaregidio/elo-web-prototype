import type {
  SyncConfigStatusResponse,
  SyncConfigView,
} from '../../features/sync-config/types/sync-config.types'
import type { ReplayContext, ReplayJob } from '../../features/sync-ops/types/sync-ops.types'
import type { SyncPolicyStatusResponse } from '../../features/sync-policy/types/sync-policy.types'
import { daysAgoIso } from './dates'

export const INITIAL_SYNC_CONFIG: SyncConfigView = {
  draft: {
    tenants: ['101', '102', '104'],
    units: ['1001', '1002', '2001', '4001'],
    partners: ['501', '502', '503'],
    giftTypes: {
      '501': ['9001', '9002'],
      '502': ['9003'],
    },
    revision: 4,
    updatedBy: 'Edgar Silva (Admin GAV)',
    updatedAt: daysAgoIso(2, 16, 0),
  },
  published: {
    version: 4,
    filter: {
      tenants: ['101', '102', '104'],
      units: ['1001', '1002', '2001', '4001'],
      partners: ['501', '502', '503'],
      giftTypes: {
        '501': ['9001', '9002'],
        '502': ['9003'],
      },
    },
    publishedBy: 'Edgar Silva (Admin GAV)',
    publishedAt: daysAgoIso(2, 16, 5),
    draftRevision: 4,
  },
  draftDiffersFromPublished: false,
  push: {
    status: 'CONFIRMED',
    version: 4,
    requestedAt: daysAgoIso(2, 16, 5),
    acceptedAt: daysAgoIso(2, 16, 6),
    error: null,
    backfillJobs: [],
  },
}

export function buildSyncConfigStatus(view: SyncConfigView): SyncConfigStatusResponse {
  return {
    push: view.push,
    remote: {
      reachable: true,
      refreshing: false,
      present: true,
      version: view.published?.version ?? 4,
      appliedAt: view.push.acceptedAt ?? daysAgoIso(2, 16, 6),
      receivedAt: view.push.requestedAt ?? daysAgoIso(2, 16, 5),
      source: 'database',
      matchesPublished: !view.draftDiffersFromPublished,
      filter: view.published?.filter ?? null,
      error: null,
      readAt: new Date().toISOString(),
    },
  }
}

export const INITIAL_SYNC_POLICY_STATUS: SyncPolicyStatusResponse = {
  push: {
    status: 'CONFIRMED',
    version: 12,
    requestedAt: daysAgoIso(3, 14, 0),
    acceptedAt: daysAgoIso(3, 14, 1),
    error: null,
  },
  remote: {
    reachable: true,
    present: true,
    version: 12,
    receivedAt: daysAgoIso(3, 14, 0),
    appliedAt: daysAgoIso(3, 14, 1),
    matchesPublished: true,
    ledgerActive: 4,
    ledgerFrozen: 1,
    error: null,
    readAt: new Date().toISOString(),
  },
}

export const INITIAL_REPLAY_CONTEXT: ReplayContext = {
  resources: [
    { value: 'gift', label: 'Brindes (Vouchers)' },
    { value: 'couple', label: 'Casais (Beneficiários)' },
    { value: 'giftType', label: 'Tipos de Brinde (Benefícios)' },
    { value: 'supplier', label: 'Fornecedores (Parceiros)' },
    { value: 'company', label: 'Empresas' },
    { value: 'businessUnit', label: 'Unidades de Negócio' },
    { value: 'pjBeneficiary', label: 'Beneficiários PJ' },
    { value: 'employeeBeneficiary', label: 'Colaboradores' },
  ],
  maxKeys: 50,
  reasonMinLength: 10,
  reasonMaxLength: 300,
  emailFlags: {
    voucherIssuedEmail: true,
    voucherCancelledEmail: true,
  },
  issuedEmailTargets: [
    {
      kind: 'COMPANY',
      id: 'comp-gav-porto',
      name: 'GAV Porto de Galinhas Resorts S.A.',
      companyName: 'GAV Porto de Galinhas Resorts S.A.',
      exceptUnits: [],
    },
    {
      kind: 'COMPANY',
      id: 'comp-gav-salinas',
      name: 'GAV Salinas Park Resort Ltda.',
      companyName: 'GAV Salinas Park Resort Ltda.',
      exceptUnits: [],
    },
  ],
}

export const INITIAL_REPLAY_JOBS: Record<string, ReplayJob> = {}
