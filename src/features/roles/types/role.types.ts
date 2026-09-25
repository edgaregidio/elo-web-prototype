export interface Role {
  id: string
  name: string
  label?: string
  description?: string
}

/** Os dois perfis contratados por um estabelecimento. Nunca derive isto do
 * texto exibido: o nome é o identificador estável que a API aceita. */
export function isPartnerRole(role: Pick<Role, 'name'>): boolean {
  return role.name === 'PARTNER_ADMIN' || role.name === 'PARTNER_OPERATOR'
}
