import { createContext } from 'react'
import type { LoginCredentials, User } from '../types/auth.types'

export interface AuthContextType {
  user: User | null
  isAuthenticated: boolean
  isInitializing: boolean
  isLoggingIn: boolean
  loginError: string | null
  /**
   * A sessão está autenticada mas a conta central não tem vínculo ativo com
   * nenhuma empresa: a API responde 403 `NO_ACTIVE_MEMBERSHIP` em toda rota
   * fora de `/auth/*`. Quem lê isto troca o app por uma única tela
   * explicativa em vez de repetir o erro lista a lista.
   */
  noActiveMembership: boolean
  login: (credentials: LoginCredentials) => Promise<void>
  logout: () => void
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined)
