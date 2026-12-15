import type { AuditEntry } from '../../features/audit/api/audit-api'
import type { SecurityEvent } from '../../features/audit/api/security-events-api'
import { daysAgoIso } from './dates'

export const INITIAL_AUDIT_ENTRIES: AuditEntry[] = [
  {
    id: 'aud-001',
    entity: 'STATEMENT',
    entityId: 'stm-005',
    action: 'APPROVE',
    actorUserId: 'usr-admin-01',
    payload: { previousStatus: 'IN_REVIEW', nextStatus: 'APPROVED', totalDueCents: 630000 },
    occurredAt: daysAgoIso(1, 17, 14),
  },
  {
    id: 'aud-002',
    entity: 'VOUCHER',
    entityId: 'vch-001',
    action: 'CONSUME',
    actorUserId: 'usr-partner-01',
    payload: { code: 'GAV-8492-104A', method: 'QR', establishmentId: 'est-01' },
    occurredAt: daysAgoIso(0, 12, 42),
  },
  {
    id: 'aud-003',
    entity: 'VOUCHER',
    entityId: 'vch-005',
    action: 'ISSUE',
    actorUserId: 'usr-admin-01',
    payload: { code: 'GAV-9920-775E', origin: 'CORPORATE', valueSnapshotCents: 25000 },
    occurredAt: daysAgoIso(1, 11, 30),
  },
  {
    id: 'aud-004',
    entity: 'EXCEPTION',
    entityId: 'exc-002',
    action: 'ADJUDICATE',
    actorUserId: 'usr-admin-01',
    payload: { decision: 'APPROVED', valueSettledCents: 20000 },
    occurredAt: daysAgoIso(16, 10, 0),
  },
  {
    id: 'aud-005',
    entity: 'USER',
    entityId: 'usr-fin-01',
    action: 'GRANT_ASSIGNED',
    actorUserId: 'usr-admin-01',
    payload: { permissions: ['voucher.cancel'] },
    occurredAt: daysAgoIso(15, 14, 10),
  },
  {
    id: 'aud-006',
    entity: 'VOUCHER',
    entityId: 'vch-008',
    action: 'CANCEL',
    actorUserId: 'usr-admin-01',
    payload: { code: 'GAV-1187-504H', reason: 'Emitido com valor incorreto; reemitido posteriormente.' },
    occurredAt: daysAgoIso(11, 16, 20),
  },
]

export const INITIAL_SECURITY_EVENTS: SecurityEvent[] = [
  {
    id: 'sec-001',
    type: 'DUPLICATE_USE_ATTEMPT',
    voucherId: 'vch-001',
    establishmentId: 'est-01',
    validationEventId: 'vval-vch-001-dup',
    details: { code: 'GAV-8492-104A', ip: '187.44.12.90', device: 'POS-Android-04' },
    occurredAt: daysAgoIso(0, 13, 5),
  },
  {
    id: 'sec-002',
    type: 'ATTEMPT_ON_EXPIRED',
    voucherId: 'vch-007',
    establishmentId: 'est-01',
    validationEventId: 'vval-vch-007-exp',
    details: { code: 'GAV-2048-619G', expiredDaysAgo: 9 },
    occurredAt: daysAgoIso(3, 19, 40),
  },
  {
    id: 'sec-003',
    type: 'ATTEMPT_ON_CANCELLED',
    voucherId: 'vch-008',
    establishmentId: 'est-03',
    validationEventId: 'vval-vch-008-can',
    details: { code: 'GAV-1187-504H', reason: 'ELO_CANCELLED' },
    occurredAt: daysAgoIso(5, 20, 12),
  },
  {
    id: 'sec-004',
    type: 'SIGNATURE_FAILURE',
    voucherId: null,
    establishmentId: 'est-02',
    validationEventId: null,
    details: { qrKid: 'kid-unknown', payloadLength: 142 },
    occurredAt: daysAgoIso(7, 11, 22),
  },
]
