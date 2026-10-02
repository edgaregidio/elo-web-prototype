import { useQuery } from '@tanstack/react-query'
import { ApiError } from '../../../lib/api/api-error'

export type OptionalSection<T> =
  | { status: 'loading'; data?: undefined; retry: () => void }
  | { status: 'hidden'; data?: undefined; retry: () => void }
  | { status: 'error'; data?: undefined; retry: () => void }
  | { status: 'ready'; data: T; retry: () => void }

/**
 * Uma seção que só alguns perfis veem: 403 vira "ausente" (`hidden`), não erro.
 * 404 também vira `hidden`: o voucher já carregou, então 404 numa seção quer
 * dizer que ele saiu do escopo do perfil (ou a seção não existe para ele) —
 * "Tentar novamente" não mudaria nada. Outros erros viram `error`, com `retry`.
 */
export function useOptionalSection<T>(
  queryKey: readonly unknown[],
  queryFn: () => Promise<T>,
  enabled = true,
): OptionalSection<T> {
  const q = useQuery({ queryKey, queryFn, enabled, retry: false })
  const retry = () => void q.refetch()
  if (q.error instanceof ApiError && (q.error.status === 403 || q.error.status === 404)) {
    return { status: 'hidden', retry }
  }
  if (q.isError) return { status: 'error', retry }
  if (q.isPending) return { status: 'loading', retry }
  return { status: 'ready', data: q.data as T, retry }
}
