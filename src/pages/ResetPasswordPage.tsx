import React, { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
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
 * Sem `Referer` enquanto a página está aberta: o token do link está no
 * endereço e não pode ir de carona para nenhum outro site (imagem, fonte,
 * link). A rota também recebe `Referrer-Policy: no-referrer` do servidor
 * (vercel.json) na primeira carga.
 */
function useNoReferrer() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'referrer'
    meta.content = 'no-referrer'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])
}

/**
 * Aberta pelo link do e-mail (PP-40). Público: não pede sessão e não cria uma —
 * em sucesso o usuário volta ao login e entra com a senha nova. O token fica
 * na URL (`/redefinir-senha/:token`), para reabrir ou colar o link continuar
 * funcionando; por isso a página não manda `Referer`.
 */
export function ResetPasswordPage() {
  const { token = '' } = useParams()
  useNoReferrer()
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
    </AuthPageShell>
  )
}
