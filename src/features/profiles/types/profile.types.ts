import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'

/**
 * Contract boundary for PP-47. No endpoint is called until the API publishes
 * `/profiles`; keeping it here makes the transport replacement mechanical.
 */
export interface PermissionProfile {
  id: string
  name: string
  label: string
  description: string
  kind: 'gav' | 'partner'
  immutable: boolean
  permissions?: PermissionFlag[]
  /**
   * PP-358: o perfil carrega flags de administração de empresa; quem não é
   * Pagana não pode atribuí-lo (a API recusa com 403 `SUPERADMIN_REQUIRED`).
   */
  restricted?: boolean
}

export type ProfileDraft = Required<
  Pick<PermissionProfile, 'name' | 'label' | 'description' | 'kind' | 'permissions'>
>
export type ProfileUpdate = Partial<Pick<ProfileDraft, 'label' | 'description' | 'permissions'>>
