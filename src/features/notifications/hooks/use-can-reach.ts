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
  const { can } = usePermission()
  const { noActiveMembership } = useAuth()
  return useCallback(
    (requirement: PermissionRequirement) => !noActiveMembership && can(requirement),
    [can, noActiveMembership],
  )
}
