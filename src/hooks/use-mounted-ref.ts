import { useEffect, useRef } from 'react'

/**
 * `ref.current` diz se o componente ainda está montado — para o callback de
 * uma chamada assíncrona não mexer em estado (nem abrir modal) depois que a
 * página saiu.
 */
export function useMountedRef() {
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  return mounted
}
