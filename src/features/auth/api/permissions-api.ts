import { apiRequest } from '../../../lib/api/api-client'
import type {
  PermissionCategory,
  RemotePermissionDefinition,
} from '../permissions/permission-catalog'

/**
 * O catálogo inteiro, como a API o serve: as duas gerações (ADR-0034) e
 * também nomes que esta build ainda não conhece. Nada é descartado (PP-473
 * AC3): quem não sabe agrupar um nome o põe em "Outras", e as guardas de rota
 * só olham os nomes que declaram (`PermissionFlag`).
 */
export async function listPermissions(): Promise<RemotePermissionDefinition[]> {
  return apiRequest<RemotePermissionDefinition[]>('/permissions', { op: 'permission.list' })
}

/**
 * As categorias do catálogo v2, na ordem de apresentação
 * (`GET /permissions/categories`). Só apresentação: uma falha aqui não avisa
 * "sistema indisponível" (`skipHealthNotification`), a tela só não agrupa.
 */
export async function listPermissionCategories(): Promise<PermissionCategory[]> {
  return apiRequest<PermissionCategory[]>('/permissions/categories', {
    op: 'permission.categories',
    skipHealthNotification: true,
  })
}
