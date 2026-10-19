// src/hooks/use-media-query.ts
import { useEffect, useState } from 'react'

/** Synchronous initial read (no one-frame flash of the wrong value) plus a `matchMedia` change listener — never a continuous resize poll (PP-470). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)

  useEffect(() => {
    const mql = window.matchMedia(query)
    const listener = () => setMatches(mql.matches)
    setMatches(mql.matches)
    mql.addEventListener('change', listener)
    return () => mql.removeEventListener('change', listener)
  }, [query])

  return matches
}
