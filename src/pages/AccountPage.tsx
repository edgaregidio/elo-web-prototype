import React, { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { notify } from '../components/@core/CustomToast'
import { useAuth } from '../features/auth/context/use-auth'
import { useSubmitLock } from '../features/auth/hooks/use-submit-lock'
import {
  PASSWORD_MESSAGES,
  classifyPasswordChangeError,
  validateNewPassword,
} from '../features/auth/password-rules'
import type { ChangePasswordInput } from '../features/auth/types/auth.types'

const inputClass =
  'w-full rounded-2xl border border-border bg-page px-4 py-3 text-text-base font-semibold outline-none focus:border-primary'

/** Troca voluntária da própria senha (PP-45). Todo perfil tem acesso. */
export function AccountPage() {
  const { changeOwnPassword } = useAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const lock = useSubmitLock()

  // Mesmo padrão das outras telas de senha: useMutation + trava síncrona.
  // As senhas vão em `variables`: `reset()` ao terminar e `gcTime` curto para
  // a mutation cache não guardá-las.
  const change = useMutation({
    mutationFn: (input: ChangePasswordInput) => changeOwnPassword(input),
    gcTime: 1000,
    // Offline, a troca não fica pausada em silêncio: sai e a falha aparece.
    networkMode: 'always',
    onSuccess: () => {
      notify.success('Senha alterada')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    },
    onError: (error) => {
      const failure = classifyPasswordChangeError(error)
      switch (failure.kind) {
        case 'field':
          setFieldError(failure.message)
          break
        case 'currentInvalid':
          setFieldError(PASSWORD_MESSAGES.currentInvalid)
          break
        case 'alreadyChanged':
          // O provider já encerrou a sessão e deixou o aviso no login.
          break
        case 'changedElsewhere':
          notify.warning('Senha alterada', PASSWORD_MESSAGES.changedSignInAgain)
          break
        case 'sessionEnded':
          // `SessionEndedError`: o provider já encerrou a sessão (e, se era o
          // caso, deixou o aviso no login). Nada a dizer aqui.
          break
        default:
          // Rede, 5xx, `code` desconhecido fora de 401: a sessão segue, e o
          // operador precisa saber que não deu certo.
          notify.error(
            'Alterar senha',
            'Não foi possível alterar a senha. Tente novamente em instantes.',
          )
      }
    },
    onSettled: () => {
      lock.release()
      change.reset()
    },
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!currentPassword) {
      setFieldError(PASSWORD_MESSAGES.currentRequired)
      return
    }
    const localError = validateNewPassword({
      newPassword,
      confirmPassword,
      isSameAsCurrent: (password) => password === currentPassword,
    })
    if (localError) {
      setFieldError(localError)
      return
    }
    if (!lock.acquire()) return
    setFieldError(null)
    change.mutate({ currentPassword, newPassword, confirmPassword })
  }

  return (
    <div className="flex flex-col gap-8 max-w-xl">
      <h1 className="text-3xl font-black tracking-tighter text-text-base">Minha conta</h1>
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-border bg-card p-8 shadow-sm flex flex-col gap-5"
      >
        <h2 className="text-lg font-black uppercase tracking-tighter text-text-base">
          Alterar senha
        </h2>
        <label htmlFor="account-current" className="text-sm font-bold text-text-muted">
          Senha atual
        </label>
        <input
          id="account-current"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          className={inputClass}
        />
        <label htmlFor="account-new" className="text-sm font-bold text-text-muted">
          Nova senha
        </label>
        <input
          id="account-new"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className={inputClass}
        />
        <label htmlFor="account-confirm" className="text-sm font-bold text-text-muted">
          Confirmar nova senha
        </label>
        <input
          id="account-confirm"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          className={inputClass}
        />
        {fieldError && (
          <p role="alert" className="text-sm font-semibold text-red-500">
            {fieldError}
          </p>
        )}
        <button
          type="submit"
          disabled={change.isPending}
          className="self-end cursor-pointer bg-primary hover:bg-primary-hover disabled:opacity-60 text-white px-8 py-3 rounded-2xl font-bold"
        >
          Alterar senha
        </button>
      </form>
    </div>
  )
}
