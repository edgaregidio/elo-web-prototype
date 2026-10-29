import { useQuery } from '@tanstack/react-query'
import { listUserGrants } from './api/user-access-api'
import type { PermissionGrant, PermissionGrantStatus } from './types/user.types'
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

/**
 * Todas as páginas de `GET /users/{id}/grants`, com ou sem filtro de status.
 * Falha em vez de devolver meia lista: página fora do offset pedido, ou página
 * vazia antes do total, é resposta em que não dá para confiar (a mesma tranca
 * do `allPages` de `user-access-api.ts`).
 */
export async function listAllUserGrants(
  userId: string,
  status?: PermissionGrantStatus,
): Promise<PermissionGrant[]> {
  const all: PermissionGrant[] = []
  let offset = 0
  while (true) {
    const page = await listUserGrants(userId, {
      ...(status ? { status } : {}),
      limit: GRANTS_BATCH,
      offset,
    })
    if (page.offset !== offset || (page.items.length === 0 && offset < page.total)) {
      throw new Error('A API não retornou a página de concessões solicitada.')
    }
    all.push(...page.items)
    offset += page.items.length
    if (offset >= page.total) return all
  }
}

function listAllWithStatus(
  userId: string,
  status: 'ACTIVE' | 'EXPIRED',
): Promise<PermissionGrant[]> {
  return listAllUserGrants(userId, status)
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
