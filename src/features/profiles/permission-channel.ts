import { usePermissionsCatalog } from '../auth/hooks/use-permissions-catalog'
import type { PermissionFlag } from '../auth/permissions/permissions.catalog'
import { PERMISSION_PRESENTATION, type PermissionChannel } from './permission-presentation'

/**
 * O canal de uma permissão, numa ordem só: catálogo da API (`GET /permissions`)
 * → canal da própria concessão → apresentação local → nada. Todas as telas
 * resolvem por aqui, para a mesma permissão nunca mostrar dois rótulos.
 */
export function resolvePermissionChannel(
  flag: PermissionFlag,
  sources: {
    catalog?: readonly { name: PermissionFlag; channel?: PermissionChannel }[]
    grantChannel?: PermissionChannel
  } = {},
): PermissionChannel | undefined {
  return (
    sources.catalog?.find((item) => item.name === flag)?.channel ??
    sources.grantChannel ??
    PERMISSION_PRESENTATION[flag]?.channel
  )
}

/** O resolvedor ligado ao catálogo em cache (o mesmo do seletor de permissões). */
export function usePermissionChannel() {
  const catalog = usePermissionsCatalog(true).data
  return (flag: PermissionFlag, grantChannel?: PermissionChannel) =>
    resolvePermissionChannel(flag, { catalog, grantChannel })
}
