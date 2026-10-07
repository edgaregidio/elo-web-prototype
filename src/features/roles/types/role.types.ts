import type { UserRole } from '../../../types/user'

export interface Role {
  id: string
  name: string
  label?: string
  description?: string
  permissions?: string[]
}

/** Os dois perfis contratados por um estabelecimento. Nunca derive isto do
 * texto exibido: o nome é o identificador estável que a API aceita. */
export const PARTNER_ROLE_NAMES = [
  'PARTNER_ADMIN',
  'PARTNER_OPERATOR',
] as const satisfies readonly UserRole[]

export type PartnerRoleName = (typeof PARTNER_ROLE_NAMES)[number]

export function isPartnerRole(
  role: Pick<Role, 'name'>,
): role is Pick<Role, 'name'> & { name: PartnerRoleName } {
  return (PARTNER_ROLE_NAMES as readonly string[]).includes(role.name)
}
