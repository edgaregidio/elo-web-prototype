import React, { useState } from 'react'
import { notify } from '../components/@core/CustomToast'
import { AuthPageShell } from '../features/auth/components/AuthPageShell'
import { NewPasswordFields } from '../features/auth/components/NewPasswordFields'
import { useSubmitLock } from '../features/auth/hooks/use-submit-lock'
import { useAuth } from '../features/auth/context/use-auth'
import {
  PASSWORD_MESSAGES,
  PasswordAlreadyChangedError,
  passwordFieldError,
  validateNewPassword,
} from '../features/auth/password-rules'
import { ApiError } from '../lib/api/api-error'

const SUBTITLE = {
  ADMIN_RESET: 'O administrador pediu que você troque sua senha.',
  TEMPORARY_PASSWORD: 'Você entrou com uma senha temporária. Defina sua nova senha para continuar.',
} as const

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
  const [saving, setSaving] = useState(false)
  // Dois submits no mesmo tick (antes de `saving` desabilitar o botão)
  // mandariam duas trocas.
  const lock = useSubmitLock()

  if (!pendingPasswordChange) return null

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // A senha atual não chega à página: o provider responde se é a mesma.
    const localError = validateNewPassword({ newPassword, confirmPassword, isSameAsCurrent })
    if (localError) {
      setFieldError(localError)
      return
    }
    if (!lock.acquire()) return
    setFieldError(null)
    setSaving(true)
    try {
      await completePasswordChange(newPassword, confirmPassword)
      notify.success('Senha alterada!')
    } catch (error) {
      setSaving(false)
      const fieldMessage = passwordFieldError(error)
      if (error instanceof PasswordAlreadyChangedError) {
        // O provider já encerrou a sessão e deixou o aviso no login
        // (`PASSWORD_MESSAGES.alreadyChanged`): a rota volta para lá sozinha.
      } else if (fieldMessage) {
        setFieldError(fieldMessage)
      } else if (error instanceof ApiError && error.isCurrentPasswordInvalid) {
        // A senha do login (guardada no provider) já não confere — ex.: o
        // administrador gerou outra temporária enquanto esta tela estava
        // aberta. Não adianta tentar de novo daqui: volta ao login.
        cancelPasswordChange()
        notify.error('Troca de senha', PASSWORD_MESSAGES.currentChangedSinceLogin)
      } else if (error instanceof ApiError && error.isTemporaryPasswordExpired) {
        cancelPasswordChange()
        notify.error('Troca de senha', PASSWORD_MESSAGES.temporaryExpired)
      } else if (error instanceof ApiError && error.isUnauthorized && !error.code) {
        // 401 sem código: o próprio token restrito venceu ou foi revogado.
        cancelPasswordChange()
        notify.error('Troca de senha', PASSWORD_MESSAGES.restrictedExpired)
      } else {
        notify.error(
          'Troca de senha',
          'Não foi possível salvar a senha. Tente novamente em instantes.',
        )
      }
    } finally {
      lock.release()
    }
  }

  return (
    <AuthPageShell title="Defina uma nova senha" subtitle={SUBTITLE[pendingPasswordChange.reason]}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-8">
        <NewPasswordFields
          idPrefix="forced"
          newPassword={newPassword}
          confirmPassword={confirmPassword}
          onNewPasswordChange={setNewPassword}
          onConfirmPasswordChange={setConfirmPassword}
          error={fieldError}
        />

        <button
          type="submit"
          disabled={saving}
          className="w-full bg-primary hover:bg-primary-hover disabled:opacity-60 text-white h-16 rounded-xl font-bold text-lg"
        >
          Salvar e entrar
        </button>
        <button
          type="button"
          onClick={cancelPasswordChange}
          disabled={saving}
          className="self-center text-sm font-bold text-text-muted hover:text-primary disabled:opacity-60"
        >
          Sair
        </button>
      </form>
    </AuthPageShell>
  )
}
