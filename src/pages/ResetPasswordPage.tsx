import React, { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { notify } from '../components/@core/CustomToast'
import { confirmPasswordResetApi } from '../features/auth/api/auth-api'
import { NewPasswordFields } from '../features/auth/components/NewPasswordFields'
import { PASSWORD_MESSAGES, validateNewPassword } from '../features/auth/password-rules'
import { ApiError } from '../lib/api/api-error'

/**
 * Aberta pelo link do e-mail (PP-40). Público: não pede sessão e não cria uma —
 * em sucesso o usuário volta ao login e entra com a senha nova.
 */
export function ResetPasswordPage() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [tokenInvalid, setTokenInvalid] = useState(false)
  // Guarda síncrona: o `isPending` só chega no próximo render (o TanStack
  // notifica em lote), e dois submits no mesmo tick não podem esperar por ele.
  const inFlight = useRef(false)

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
      if (error instanceof ApiError && error.isPasswordResetTokenInvalid) {
        setTokenInvalid(true)
      } else if (error instanceof ApiError && error.code === 'PASSWORD_CONFIRMATION_MISMATCH') {
        setFieldError(PASSWORD_MESSAGES.mismatch)
      } else if (error instanceof ApiError && error.status === 400 && !error.code) {
        // O tamanho da senha já foi checado aqui; um 400 sem código (o
        // ValidationPipe) sobra para o token mal formado — link cortado ou
        // adulterado. Para o usuário é o mesmo caso do link inválido.
        setTokenInvalid(true)
      } else {
        notify.error(
          'Redefinir senha',
          'Não foi possível salvar a senha. Tente novamente em instantes.',
        )
      }
    },
    onSettled: () => {
      inFlight.current = false
    },
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (inFlight.current) return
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
    setFieldError(null)
    inFlight.current = true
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
        {tokenInvalid ? (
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
