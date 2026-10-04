import React, { useState } from 'react'
import { notify } from '../components/@core/CustomToast'
import { useAuth } from '../features/auth/context/use-auth'
import {
  PASSWORD_MESSAGES,
  apiValidationMessage,
  validateNewPassword,
} from '../features/auth/password-rules'
import { ApiError } from '../lib/api/api-error'

const inputClass =
  'w-full rounded-2xl border border-border bg-page px-4 py-3 text-text-base font-semibold outline-none focus:border-primary'

/** Troca voluntária da própria senha (PP-45). Todo perfil tem acesso. */
export function AccountPage() {
  const { changeOwnPassword } = useAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const localError = validateNewPassword({
      newPassword,
      confirmPassword,
      isSameAsCurrent: (password) => password === currentPassword,
    })
    if (localError) {
      setFieldError(localError)
      return
    }
    setFieldError(null)
    setSaving(true)
    try {
      await changeOwnPassword({ currentPassword, newPassword, confirmPassword })
      notify.success('Senha alterada')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (error) {
      const validationMessage = apiValidationMessage(error)
      if (validationMessage) {
        setFieldError(validationMessage)
      } else if (error instanceof ApiError && error.code === 'CURRENT_PASSWORD_INVALID') {
        setFieldError(PASSWORD_MESSAGES.currentInvalid)
      } else if (error instanceof ApiError && error.code === 'PASSWORD_CONFIRMATION_MISMATCH') {
        setFieldError(PASSWORD_MESSAGES.mismatch)
      } else if (error instanceof ApiError && error.code === 'PASSWORD_UNCHANGED') {
        setFieldError(PASSWORD_MESSAGES.unchanged)
      } else if (error instanceof ApiError && error.isUnauthorized) {
        // 401 sem código chega aqui só depois de o refresh compartilhado do
        // api-client ter sido recusado: ele já limpou os tokens e disparou o
        // fim de sessão (a rota protegida manda ao login). Resta o aviso.
        notify.error('Alterar senha', PASSWORD_MESSAGES.sessionExpired)
      } else {
        notify.error(
          'Alterar senha',
          'Não foi possível alterar a senha. Tente novamente em instantes.',
        )
      }
    } finally {
      setSaving(false)
    }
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
          disabled={saving}
          className="self-end cursor-pointer bg-primary hover:bg-primary-hover disabled:opacity-60 text-white px-8 py-3 rounded-2xl font-bold"
        >
          Alterar senha
        </button>
      </form>
    </div>
  )
}
