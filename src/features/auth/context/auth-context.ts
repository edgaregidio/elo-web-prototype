import { createContext } from 'react'
import type { AuthLock } from '../storage/token-store'
import type {
  ChangePasswordInput,
  LoginCredentials,
  PasswordChangeReason,
  User,
} from '../types/auth.types'

/** O desfecho de `writeOwnAccount` quando a escrita valeu. */
export interface OwnAccountWriteOutcome<T> {
  /** A sessão acabou com a escrita: a tela já é a do login, com o aviso. */
  sessionEnded: boolean
  result: T
}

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
   * `PATCH /users/{eu}` e afins (PP-203): roda a escrita sob a trava de
   * credencial (passe o `lock` ao `apiRequest`) e, depois, pergunta ao
   * servidor se a sessão sobreviveu (PP-180) — `/auth/me` e, num 401 sem
   * prova, um refresh. Revogada: encerra com o aviso no login — `deactivates`
   * (o PATCH mandou `active: false`) rotula a desativação, senão "seus
   * acessos mudaram" — e devolve `sessionEnded: true`: a tela não faz mais
   * nenhuma requisição. Viva: atualiza o perfil da tela e devolve `false`.
   * Falha de sessão vira `SessionEndedError` (já avisada). Resposta perdida
   * (rede, 5xx) com a sessão revogada também, com o aviso cauteloso; com a
   * sessão viva, o perfil é atualizado e o erro volta como veio.
   */
  writeOwnAccount: <T>(
    write: (lock: AuthLock) => Promise<T>,
    options: { deactivates: boolean },
  ) => Promise<OwnAccountWriteOutcome<T>>
  /**
   * Relê o `/auth/me` e atualiza o perfil da tela (PP-248: depois de validar o
   * e-mail, o aviso some na hora). Sem sessão na tela, não faz nada; uma
   * falha mantém o perfil atual. Nunca rejeita.
   */
  refreshProfile: () => Promise<void>
  /**
   * PP-250 — depois de uma confirmação de e-mail aceita (`/validar-email`):
   * relê o `/auth/me` e diz se a sessão da tela sobreviveu. `'ended'`: era a
   * confirmação de uma troca de e-mail pendente (a tela sabia de um
   * `pendingEmail`), que muda a credencial e encerra as sessões da conta — a
   * tela já foi resetada, com o aviso "entre com o e-mail novo" no login.
   * `'alive'`: perfil atualizado (ou sem resposta, sessão mantida).
   * `'signedOut'`: não havia sessão na tela, ou ela acabou pelo caminho
   * normal (sem troca pendente, um `SESSION_REVOKED` é "expirou"). Nunca rejeita.
   *
   * `confirmed`: a página tem o 204 deste link (ou "já usado" depois de uma
   * tentativa sua sem resposta). Com troca pendente e as releituras sem
   * resposta, encerra a sessão — a troca PODE ter sido aplicada — mas como
   * `'endedUnconfirmed'` (aviso neutro): a página é pública e o link pode ser
   * de OUTRA conta aberta no mesmo navegador, então só a revogação vista
   * (`SESSION_REVOKED`) prova `'ended'` ("E-mail alterado"). Sem o 204 (ex.:
   * a volta para a aba), fica `'alive'`.
   */
  settleSessionAfterEmailConfirm: (options?: {
    confirmed?: boolean
  }) => Promise<'alive' | 'ended' | 'endedUnconfirmed' | 'signedOut'>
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
