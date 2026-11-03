import { env } from '../../../../config/env'
import { usePermission } from '../hooks/use-permission'

/**
 * A conta usa a área do parceiro (`/parceiro`, PP-526)? Só conta de
 * estabelecimento — `!isCentral`, o mesmo sinal de `RequireCentral` — e só
 * com a flag `VITE_PARTNER_WEB` ligada: desligada, o parceiro segue no painel
 * de sempre. Sem usuário, `isCentral` é `false` e não diz nada: não conta.
 */
export function usePartnerArea(): boolean {
  const { user, isCentral } = usePermission()
  return env.partnerWeb && Boolean(user) && !isCentral
}
