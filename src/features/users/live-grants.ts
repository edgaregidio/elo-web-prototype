import { useQuery } from '@tanstack/react-query'
import { listUserGrants } from './api/user-access-api'
import type { PermissionGrant } from './types/user.types'
import { userGrantsKey } from './user-grants'

const GRANTS_BATCH = 200

/**
 * As adicionais que ainda contam (vigentes e vencidas), pelo filtro `status` da
 * API e página a página até esgotar: as revogadas não entram, então um
 * histórico longo de concessões e revogações nunca empurra uma vigente para
 * fora da leitura.
 */
export async function listLiveGrants(userId: string): Promise<PermissionGrant[]> {
  // Os dois status em paralelo; a falha de um falha a leitura toda: meia
  // lista esconderia, sem aviso, vigentes ou vencidas revogáveis.
  const [active, expired] = await Promise.all([
    listAllWithStatus(userId, 'ACTIVE'),
    listAllWithStatus(userId, 'EXPIRED'),
  ])
  return [...active, ...expired]
}

async function listAllWithStatus(
  userId: string,
  status: 'ACTIVE' | 'EXPIRED',
): Promise<PermissionGrant[]> {
  const all: PermissionGrant[] = []
  let offset = 0
  while (true) {
    const page = await listUserGrants(userId, { status, limit: GRANTS_BATCH, offset })
    all.push(...page.items)
    offset += page.items.length
    if (page.items.length === 0 || offset >= page.total) break
  }
  return all
}

export const additionalGrantsKey = (userId: string) =>
  [...userGrantsKey(userId), 'additional'] as const

/** A leitura das adicionais vivas da conta; a seção e a página dividem o cache. */
export function useLiveGrants(userId: string, enabled = true) {
  return useQuery({
    queryKey: additionalGrantsKey(userId),
    queryFn: () => listLiveGrants(userId),
    enabled,
  })
}
