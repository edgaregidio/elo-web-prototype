import React, { useState } from 'react'
import { notify } from '../components/@core/CustomToast'
import { AuthPageShell } from '../features/auth/components/AuthPageShell'
import { AuthSubmitButton } from '../features/auth/components/form'
import { NewPasswordFields } from '../features/auth/components/NewPasswordFields'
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
    <AuthPageShell
      title="Defina uma nova senha"
      subtitle={SUBTITLE[pendingPasswordChange.reason] ?? SUBTITLE_FALLBACK}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-8">
        <NewPasswordFields
          idPrefix="forced"
          newPassword={newPassword}
          confirmPassword={confirmPassword}
          onNewPasswordChange={setNewPassword}
          onConfirmPasswordChange={setConfirmPassword}
          error={fieldError}
          disabled={change.isPending}
        />

        <AuthSubmitButton pending={change.isPending}>Salvar e entrar</AuthSubmitButton>
        <button
          type="button"
          onClick={cancelPasswordChange}
          disabled={change.isPending}
          className="self-center text-sm font-bold text-text-muted hover:text-primary disabled:opacity-45"
        >
          Sair
        </button>
      </form>
    </AuthPageShell>
  )
}
