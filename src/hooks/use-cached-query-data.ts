import { useCallback, useSyncExternalStore } from 'react'
import { hashKey, useQueryClient, type QueryKey } from '@tanstack/react-query'

/**
 * Lê o que está no cache para `queryKey`, SEM observar a consulta — nada é
 * buscado, nada é repetido, e as opções da consulta (o `queryFn` dela) ficam
 * intocadas.
 *
 * Existe porque um segundo `useQuery` com `skipToken` na MESMA chave troca as
 * opções da consulta pelas dele (`QueryObserver.setOptions`), e a próxima
 * invalidação de quem de fato busca acharia `skipToken` como `queryFn`. Quem
 * só quer ver o dado (a faixa de status, o efeito combinado — PP-345) usa
 * isto.
 */
export function useCachedQueryData<T>(queryKey: QueryKey): T | undefined {
  const client = useQueryClient()
  // `queryKey` é um array novo a cada render: o hash dele é a identidade.
  const hash = hashKey(queryKey)
  const subscribe = useCallback(
    (onChange: () => void) =>
      // Só os eventos DESTA consulta: o cache inteiro emite a cada busca.
      client.getQueryCache().subscribe((event) => {
        if (event.query.queryHash === hash) onChange()
      }),
    [client, hash],
  )
  const read = useCallback(() => client.getQueryCache().get<T>(hash)?.state.data, [client, hash])
  return useSyncExternalStore(subscribe, read, read)
}
