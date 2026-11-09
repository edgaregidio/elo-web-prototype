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
  'canViewTenantWideStatements',
]

/**
 * PP-465: as duas flags de senha sobre outra conta. Quem não é superadmin só
 * as concede (ou atribui perfil que as traga) se as tiver (API:
 * `PASSWORD_ADMIN_FLAGS` / `assertHoldsPasswordFlags` em superadmin.policy.ts).
 * Mesma disciplina de cópia de `SUPERADMIN_RESERVED_FLAGS`.
 */
export const PASSWORD_ADMIN_FLAGS: readonly PermissionFlag[] = [
  'canSetUserPasswords',
  'canRequirePasswordChange',
]

/** A flag de senha que o chamador (não superadmin) não tem e por isso não concede. */
export function isPasswordFlagBeyondCaller(
  flag: PermissionName,
  callerPermissions: readonly string[],
): boolean {
  return (
    (PASSWORD_ADMIN_FLAGS as readonly string[]).includes(flag) && !callerPermissions.includes(flag)
  )
}

export function isReservedForSuperadmin(flag: PermissionName): boolean {
  return (SUPERADMIN_RESERVED_FLAGS as readonly string[]).includes(flag)
}

/**
 * Permissões concedidas só conta a conta, nunca por perfil: a API recusa com
 * 400 o perfil que as acrescenta. Espelha `TENANT_WIDE_STATEMENT_FLAGS` em
 * `apps/voucher-api/src/access/permissions.catalog.ts` (PP-759), à mão, pelo
 * mesmo motivo do espelho acima: `GET /permissions` não diz isso.
 */
export const ACCOUNT_ONLY_FLAGS: readonly PermissionFlag[] = ['canViewTenantWideStatements']

export function isAccountOnly(flag: PermissionName): boolean {
  return (ACCOUNT_ONLY_FLAGS as readonly string[]).includes(flag)
}
