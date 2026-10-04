import { useCallback, useRef } from 'react'

/**
 * Trava síncrona contra envio duplo. O `isPending` do `useMutation` só chega
 * no render seguinte (o TanStack notifica em lote): dois submits no mesmo tick
 * passariam por ele. `acquire()` devolve `false` se já houver um envio em
 * voo; `release()` vai no `onSettled` da mutation.
 */
export function useSubmitLock() {
  const locked = useRef(false)
  const acquire = useCallback(() => {
    if (locked.current) return false
    locked.current = true
    return true
  }, [])
  const release = useCallback(() => {
    locked.current = false
  }, [])
  return { acquire, release }
}
