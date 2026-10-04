import React, { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { notify } from '../components/@core/CustomToast'
import { confirmPasswordResetApi } from '../features/auth/api/auth-api'
import { NewPasswordFields } from '../features/auth/components/NewPasswordFields'
import { useSubmitLock } from '../features/auth/hooks/use-submit-lock'
import { passwordFieldError, validateNewPassword } from '../features/auth/password-rules'
import { ApiError } from '../lib/api/api-error'
import { describeApiError } from '../lib/api/describe-api-error'

/** Limite do `PasswordResetConfirmDto.newPassword` no voucher-api (PP-40). */
export const RESET_PASSWORD_MAX_LENGTH = 128

/** Estado de navegação que carrega o token do link (ver `ResetTokenIntake`). */
export interface ResetPasswordLocationState {
  resetToken?: string
}

/**
 * 400 sem `code` (ValidationPipe) cuja mensagem fala do `token`: link cortado
 * ou adulterado. Recusas sobre a senha também chegam como 400 sem `code` e
 * vão para o campo — nunca viram "link inválido", que mandaria pedir outro
 * link para recusar a mesma senha de novo.
 */
function isMalformedToken(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 400 &&
    !error.code &&
    /\btoken\b/i.test(error.serverMessage ?? '')
  )
}

/**
 * Aberta pelo link do e-mail (PP-40). Público: não pede sessão e não cria uma —
 * em sucesso o usuário volta ao login e entra com a senha nova. O token chega
 * no estado da navegação, não na URL: `ResetTokenIntake` o tira do endereço
 * assim que o link abre, para o segredo não ficar no histórico.
 */
export function ResetPasswordPage() {
  const location = useLocation()
  const token = (location.state as ResetPasswordLocationState | null)?.resetToken ?? ''
  const navigate = useNavigate()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [tokenInvalid, setTokenInvalid] = useState(false)
  const lock = useSubmitLock()

  const confirm = useMutation({
    mutationFn: confirmPasswordResetApi,
    onSuccess: () => {
      setNewPassword('')
      setConfirmPassword('')
      notify.success('Senha redefinida', 'Entre com a nova senha.')
      // Sem logout: a rota só abre sem sessão (`PasswordResetRoute`).
      navigate('/login', { replace: true })
    },
    onError: (error) => {
      const fieldMessage = passwordFieldError(error)
      if (
        (error instanceof ApiError && error.isPasswordResetTokenInvalid) ||
        isMalformedToken(error)
      ) {
        setTokenInvalid(true)
      } else if (fieldMessage) {
        // Confirmação diferente, nova igual à atual ou outra recusa de
        // validação da senha (ex.: acima do limite do DTO): a mensagem vai
        // para o campo e o link continua valendo.
        setFieldError(fieldMessage)
      } else {
        notify.error(
          'Redefinir senha',
          describeApiError(error, {
            fallback: 'Não foi possível salvar a senha. Tente novamente em instantes.',
          }),
        )
      }
    },
    onSettled: lock.release,
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (newPassword.length > RESET_PASSWORD_MAX_LENGTH) {
      setFieldError(`A senha pode ter no máximo ${RESET_PASSWORD_MAX_LENGTH} caracteres.`)
      return
    }
    // Sem sessão não há senha atual a comparar: a regra "diferente da atual" fica com a API.
    const localError = validateNewPassword({
      newPassword,
      confirmPassword,
      isSameAsCurrent: () => false,
    })
    if (localError) {
      setFieldError(localError)
      return
    }
    if (!lock.acquire()) return
    setFieldError(null)
    confirm.mutate({ token, newPassword, confirmPassword })
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-page p-8">
      <div className="w-full max-w-[400px] flex flex-col gap-8">
        <header>
          <h1 className="text-4xl font-bold tracking-tighter text-text-base mb-2">
            Crie uma nova senha
          </h1>
        </header>
        {tokenInvalid || !token ? (
          <div role="alert" className="flex flex-col gap-4">
            <p className="font-semibold text-text-base">Este link expirou ou já foi usado.</p>
            <Link to="/esqueci-senha" className="font-bold text-primary hover:underline">
              Pedir um novo link
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <NewPasswordFields
              idPrefix="reset"
              newPassword={newPassword}
              confirmPassword={confirmPassword}
              onNewPasswordChange={setNewPassword}
              onConfirmPasswordChange={setConfirmPassword}
              error={fieldError}
            />
            <button
              type="submit"
              disabled={confirm.isPending}
              className="w-full bg-primary hover:bg-primary-hover disabled:opacity-60 text-white h-16 rounded-xl font-bold text-lg"
            >
              Salvar nova senha
            </button>
          </form>
        )}
        <Link
          to="/login"
          className="self-center text-sm font-bold text-text-muted hover:text-primary"
        >
          Voltar ao login
        </Link>
      </div>
    </div>
  )
}
