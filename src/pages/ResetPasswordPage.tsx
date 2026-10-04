import React, { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { notify } from '../components/@core/CustomToast'
import { confirmPasswordResetApi } from '../features/auth/api/auth-api'
import { AuthPageShell } from '../features/auth/components/AuthPageShell'
import { NewPasswordFields } from '../features/auth/components/NewPasswordFields'
import { useSubmitLock } from '../features/auth/hooks/use-submit-lock'
import {
  passwordFieldError,
  passwordLength,
  validateNewPassword,
} from '../features/auth/password-rules'
import { ApiError } from '../lib/api/api-error'
import { describeApiError } from '../lib/api/describe-api-error'

/** Limite do `PasswordResetConfirmDto.newPassword` no voucher-api (PP-40). */
export const RESET_PASSWORD_MAX_LENGTH = 128

/**
 * Aberta pelo link do e-mail (PP-40). Público: não pede sessão e não cria uma —
 * em sucesso o usuário volta ao login e entra com a senha nova.
 *
 * O token vem no FRAGMENTO (`/redefinir-senha#<token>`, o formato que o
 * voucher-api monta quando `PASSWORD_RESET_URL` termina em `#`): o fragmento
 * não sai do navegador — não vai para o servidor, para os logs do CDN nem no
 * cabeçalho `Referer`. Reabrir ou colar o link continua funcionando. Links
 * antigos (`/redefinir-senha/<token>`) passam por `LegacyResetLink`, que move
 * o token para o fragmento.
 */
export function ResetPasswordPage() {
  const { hash } = useLocation()
  const token = hash.startsWith('#') ? decodeURIComponent(hash.slice(1)) : ''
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
      // Token inexistente, usado, vencido ou mal formado: a API responde
      // `PASSWORD_RESET_TOKEN_INVALID` para todos — decide só pelo `code`.
      if (error instanceof ApiError && error.isPasswordResetTokenInvalid) {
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
    if (passwordLength(newPassword) > RESET_PASSWORD_MAX_LENGTH) {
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
    <AuthPageShell title="Crie uma nova senha" backToLogin>
      {tokenInvalid || !token ? (
        <div role="alert" className="flex flex-col gap-4">
          <p className="font-semibold text-text-base">
            {token
              ? 'Este link expirou ou já foi usado.'
              : 'Este link está incompleto. Abra de novo o link do e-mail ou peça um novo.'}
          </p>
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
    </AuthPageShell>
  )
}
