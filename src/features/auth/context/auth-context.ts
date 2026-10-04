import { createContext } from 'react'
import type { AuthLock, OwnSessionEndReason } from '../storage/token-store'
import type {
  ChangePasswordInput,
  LoginCredentials,
  PasswordChangeReason,
  User,
} from '../types/auth.types'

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
  login: (credentials: LoginCredentials) => Promise<'session' | 'mustChangePassword'>
  /** Só o motivo sai do provider: token restrito e senha digitada ficam internos. */
  pendingPasswordChange: { reason: PasswordChangeReason } | null
  completePasswordChange: (newPassword: string, confirmPassword: string) => Promise<void>
  cancelPasswordChange: () => void
  /**
   * A senha informada é a mesma digitada no login da troca pendente? Deixa a
   * página checar "diferente da atual" sem que a senha saia do provider.
   */
  isSameAsCurrent: (password: string) => boolean
  changeOwnPassword: (input: ChangePasswordInput) => Promise<void>
  /**
   * Roda uma escrita do próprio usuário sobre a sua conta que a API faz
   * revogar a sessão (PP-180) e, aceita, encerra a sessão com o aviso de
   * `reason` no login — sem nenhuma requisição sair depois com o token
   * antigo. A escrita recebe a trava (passe-a ao `apiRequest`). Falha de
   * sessão vira `SessionEndedError` (já avisada); outra falha volta como veio.
   */
  endOwnSessionAfter: <T>(
    write: (lock: AuthLock) => Promise<T>,
    reason: OwnSessionEndReason,
  ) => Promise<T>
  /** Aviso para a tela de login depois de uma sessão encerrada pelo sistema. */
  sessionNotice: string | null
  /**
   * A restauração da sessão falhou por motivo transitório (rede, 5xx, 408,
   * 429): os tokens ficam e o login oferece "Tentar de novo".
   */
  restoreFailed: boolean
  /** Reexecuta a restauração da sessão guardada. */
  retrySessionRestore: () => void
  /** Tira o aviso de "sessão não confirmada" sem tocar no par guardado. */
  dismissRestoreNotice: () => void
  logout: () => void
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined)
