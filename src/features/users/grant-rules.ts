import type { PermissionName } from '../auth/permissions/permission-catalog'
import type { PermissionFlag } from '../auth/permissions/permissions.catalog'

/**
 * Permissões que só um superadmin Pagana concede (a API recusa os demais com
 * 403 `SUPERADMIN_REQUIRED`). Espelha `SUPERADMIN_RESERVED_FLAGS` da API, que
 * `GET /permissions` não expõe: a lista só serve para o formulário não oferecer
 * o que já se sabe que será recusado. A decisão final é sempre da API.
 *
 * Fonte para sincronizar À MÃO: `SUPERADMIN_RESERVED_FLAGS` em
 * `apps/voucher-api/src/access/permissions.catalog.ts` (pagana-catalog-apps).
 * Cópia aceita de propósito (revisão do PR #172): `grant-rules.test.ts` só
 * CONGELA esta cópia — mudar a lista aqui exige mudar o teste —, mas não
 * compara com a API e não detecta divergência. Se a API mudar a lista, o
 * pior caso é o formulário oferecer algo que ela recusa (403) ou travar algo
 * que ela aceitaria; a recusa final continua sendo dela.
 */
export const SUPERADMIN_RESERVED_FLAGS: readonly PermissionFlag[] = [
  'canConfigureCompanySync',
  'canManageCompanyMembers',
  'canManageGlobalSyncConfig',
  'canApproveGrantRequests',
  'canReplayTseRecords',
]

export function isReservedForSuperadmin(flag: PermissionName): boolean {
  return (SUPERADMIN_RESERVED_FLAGS as readonly string[]).includes(flag)
}

/**
 * Os pré-requisitos que faltam para a seleção valer (PP-170), fechados sob
 * transitividade: a API só declara os diretos. Ver `permission-catalog.ts`.
 */
export { missingPrerequisites } from '../auth/permissions/permission-catalog'
