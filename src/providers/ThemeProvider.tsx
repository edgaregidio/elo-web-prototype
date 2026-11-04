import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react'
import {
  DARK_QUERY,
  applyTheme,
  readStoredPreference,
  resolveTheme,
  storePreference,
  systemPrefersDark,
  type ThemePreference,
} from '../lib/theme'
import { ThemeContext } from './theme-context'

/**
 * Dono do tema da Web (PP-749): um estado só para o layout e para `/conta`.
 * O script de `index.html` já aplicou a classe `dark` antes do primeiro render;
 * aqui ela só é mantida em sincronia com a preferência e com o sistema.
 */
export function ThemeProvider({ children }: PropsWithChildren) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference)

  // O sistema só importa enquanto não houver escolha explícita: com `light` ou
  // `dark` salvo, nenhum ouvinte fica pendurado em `matchMedia`.
  const subscribeSystem = useCallback(
    (onChange: () => void) => {
      if (preference !== 'system' || typeof window.matchMedia !== 'function') return () => {}
      const media = window.matchMedia(DARK_QUERY)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    [preference],
  )
  const systemDark = useSyncExternalStore(subscribeSystem, systemPrefersDark)

  const resolvedTheme = resolveTheme(preference, systemDark)

  useEffect(() => {
    applyTheme(resolvedTheme)
  }, [resolvedTheme])

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    storePreference(next)
  }, [])

  const toggleTheme = useCallback(
    () => setPreference(resolvedTheme === 'dark' ? 'light' : 'dark'),
    [resolvedTheme, setPreference],
  )

  const value = useMemo(
    () => ({ preference, resolvedTheme, setPreference, toggleTheme }),
    [preference, resolvedTheme, setPreference, toggleTheme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
