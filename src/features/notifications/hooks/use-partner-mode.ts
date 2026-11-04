import { env } from '../../../../config/env'
import { useAuth } from '../../auth/context/use-auth'
import { describeScope } from '../../auth/scope/scope-summary'

/**
 * A caixa de notificações está no modo parceiro (PP-625/PP-626)? Conta de
 * estabelecimento (`scope.kind === 'establishment'`) com a área do parceiro
 * ligada (`VITE_PARTNER_WEB`): desligada, `/parceiro` nem existe, e os
 * destinos e filtros seguem os de sempre.
 */
export function usePartnerMode(): boolean {
  const { user } = useAuth()
  return env.partnerWeb && user != null && describeScope(user).kind === 'establishment'
}
