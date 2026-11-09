import type { PermissionChannel } from '../auth/permissions/permission-catalog'

export type { PermissionChannel }

/**
 * O texto de cada canal. O canal de uma permissão vem da API
 * (`usePermissionPresentation().channelOf`); este mapa só o escreve.
 */
export const PERMISSION_CHANNEL_LABEL: Record<PermissionChannel, string> = {
  app: 'Aplicativo',
  web: 'Portal web',
  both: 'Aplicativo e portal web',
}
