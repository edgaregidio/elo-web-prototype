import React, { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { useAuth } from '../features/auth/context/use-auth'
import type { PasswordChangeReason } from '../features/auth/types/auth.types'
import { usePasswordMutation } from '../features/auth/hooks/use-password-mutation'
import {
  PASSWORD_MESSAGES,
  classifyPasswordChangeError,
  validateNewPassword,
} from '../features/auth/password-rules'

const SUBTITLE: Record<PasswordChangeReason, string> = {
  ADMIN_RESET: 'O administrador pediu que você troque sua senha.',
  TEMPORARY_PASSWORD: 'Você entrou com uma senha temporária. Defina sua nova senha para continuar.',
}
/**
 * Motivo que o front ainda não conhece: o servidor pode mandar um novo, e o
 * tipo não protege em runtime.
 */
const SUBTITLE_FALLBACK = 'Defina sua nova senha para continuar.'

/**
 * Troca obrigatória (PP-45). Só abre com troca pendente (ver
 * `ForcedPasswordChangeRoute`). A senha atual não é pedida: é a que o usuário
 * acabou de digitar no login, guardada em memória pelo `AuthProvider`. A regra
 * "diferente da atual" é conferida aqui via `isSameAsCurrent` (sem a senha sair
 * do provider) e, de novo, pela API (`PASSWORD_UNCHANGED`).
 */
export function ForcedPasswordChangePage() {
  const { pendingPasswordChange, completePasswordChange, cancelPasswordChange, isSameAsCurrent } =
    useAuth()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)

  const change = usePasswordMutation(
    async (input: { newPassword: string; confirmPassword: string }) => {
      await completePasswordChange(input.newPassword, input.confirmPassword)
      // Aqui, e não num `onSuccess` do `mutate`: a sessão aberta já tira o
      // usuário desta tela (que desmonta), e os callbacks do `mutate` não
      // rodam depois disso.
      notify.success('Senha alterada!')
    },
    {
      onError: (error) => {
        const failure = classifyPasswordChangeError(error)
        switch (failure.kind) {
          case 'alreadyChanged':
            // O provider já encerrou a sessão e deixou o aviso no login.
            break
          case 'field':
            setFieldError(failure.message)
            break
          case 'currentInvalid':
            // A senha do login (guardada no provider) já não confere — ex.: o
            // administrador gerou outra temporária com esta tela aberta.
            cancelPasswordChange()
            notify.error('Troca de senha', PASSWORD_MESSAGES.currentChangedSinceLogin)
            break
          case 'temporaryExpired':
            cancelPasswordChange()
            notify.error('Troca de senha', PASSWORD_MESSAGES.temporaryExpired)
            break
          case 'sessionEnded':
            // 401 fora dos codes de domínio: o token restrito venceu ou foi revogado.
            cancelPasswordChange()
            notify.error('Troca de senha', PASSWORD_MESSAGES.restrictedExpired)
            break
          default:
            notify.error(
              'Troca de senha',
              'Não foi possível salvar a senha. Tente novamente em instantes.',
            )
        }
      },
    },
  )

  if (!pendingPasswordChange) return null

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // A senha atual não chega à página: o provider responde se é a mesma.
    const localError = validateNewPassword({ newPassword, confirmPassword, isSameAsCurrent })
    if (localError) {
      setFieldError(localError)
      return
    }
    setFieldError(null)
    change.submit({ newPassword, confirmPassword })
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-page p-8">
      <form onSubmit={handleSubmit} className="w-full max-w-[400px] flex flex-col gap-8">
        <header>
          <h1 className="text-4xl font-bold tracking-tighter text-text-base mb-2">
            Defina uma nova senha
          </h1>
          <p className="text-text-muted font-medium">
            {SUBTITLE[pendingPasswordChange.reason] ?? SUBTITLE_FALLBACK}
          </p>
        </header>

        <label
          htmlFor="forced-new"
          className="text-[11px] font-bold uppercase tracking-[3px] text-primary"
        >
          Nova senha
        </label>
        <div className="flex items-center border-b-2 border-border focus-within:border-primary pb-4 -mt-6">
          <KeyRound size={20} className="text-text-muted mr-4" />
          <input
            id="forced-new"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full text-lg outline-none bg-transparent text-text-base font-semibold"
          />
        </div>

        <label
          htmlFor="forced-confirm"
          className="text-[11px] font-bold uppercase tracking-[3px] text-primary"
        >
          Confirmar nova senha
        </label>
        <div className="flex items-center border-b-2 border-border focus-within:border-primary pb-4 -mt-6">
          <KeyRound size={20} className="text-text-muted mr-4" />
          <input
            id="forced-confirm"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full text-lg outline-none bg-transparent text-text-base font-semibold"
          />
        </div>

        {fieldError && (
          <p role="alert" className="text-sm font-semibold text-red-500">
            {fieldError}
          </p>
        )}

        <button
          type="submit"
          disabled={change.isPending}
          className="w-full bg-primary hover:bg-primary-hover disabled:opacity-60 text-white h-16 rounded-xl font-bold text-lg"
        >
          Salvar e entrar
        </button>
        <button
          type="button"
          onClick={cancelPasswordChange}
          disabled={change.isPending}
          className="self-center text-sm font-bold text-text-muted hover:text-primary disabled:opacity-60"
        >
          Sair
        </button>
      </form>
    </div>
  )
}
