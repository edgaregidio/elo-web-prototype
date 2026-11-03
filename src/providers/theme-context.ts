import { createContext } from 'react'
import type { ResolvedTheme, ThemePreference } from '../lib/theme'

export interface ThemeContextValue {
  /** O que o usuário escolheu (ou `system`, sem escolha). */
  preference: ThemePreference
  /** O que está aplicado agora (`system` já resolvido). */
  resolvedTheme: ResolvedTheme
  setPreference: (preference: ThemePreference) => void
  /** Atalho claro/escuro: grava a escolha oposta ao tema aplicado. */
  toggleTheme: () => void
}

/**
 * Sem `ThemeProvider` acima (telas montadas isoladamente, como nos testes), o
 * tema é o claro e a troca não faz nada. No app o `AppProviders` sempre monta
 * o provider; quem precisa do comportamento real o monta também.
 */
export const ThemeContext = createContext<ThemeContextValue>({
  preference: 'system',
  resolvedTheme: 'light',
  setPreference: () => {},
  toggleTheme: () => {},
})
