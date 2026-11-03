import { useCallback } from 'react'
import { useAuth } from '../../auth/context/use-auth'
import { usePermission } from '../../auth/hooks/use-permission'
import type { PermissionRequirement } from '../../auth/permissions/permission-requirement'
import type { CanReach } from '../link-for'

/**
 * O `canReach` do `linkFor`: o requisito da rota de destino, e nada sem
 * vínculo ativo — a caixa abre sem vínculo, mas todo destino dela (menos
 * `/meu-painel/seguranca`) fica atrás do `RequireMembership`.
 */
export function useCanReach(): CanReach {
  const { can, isPermissionsCatalogLoading } = usePermission()
  const { noActiveMembership } = useAuth()
  // Com o catálogo ainda carregando, `can` é falso para tudo: descartar o
  // destino agora faria o clique só marcar lida. Leva adiante — o
  // `RequireMembership` segura a rota até o catálogo chegar, e o
  // `RequirePermission` decide com ele.
  return useCallback(
    (requirement: PermissionRequirement) =>
      !noActiveMembership && (isPermissionsCatalogLoading || can(requirement)),
    [can, isPermissionsCatalogLoading, noActiveMembership],
  )
}
