import React, { useRef, useState } from 'react'
import { KeyRound } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { notify } from '../components/@core/CustomToast'
import { confirmPasswordResetApi } from '../features/auth/api/auth-api'
import { useAuth } from '../features/auth/context/use-auth'
import { PASSWORD_MESSAGES, validateNewPassword } from '../features/auth/password-rules'
import { ApiError } from '../lib/api/api-error'

/**
 * Aberta pelo link do e-mail (PP-40). Público: não pede sessão e não cria uma —
 * em sucesso o usuário volta ao login e entra com a senha nova.
 */
export function ResetPasswordPage() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [tokenInvalid, setTokenInvalid] = useState(false)
  const [saving, setSaving] = useState(false)
  // Guarda síncrona: dois cliques no mesmo tick não esperam o re-render.
  const inFlight = useRef(false)

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (inFlight.current) return
    // Sem sessão não há senha atual a comparar: a regra "diferente da atual" fica com a API.
    const localError = validateNewPassword({ newPassword, confirmPassword, isSameAsCurrent: () => false })
    if (localError) {
      setFieldError(localError)
      return
    }
    setFieldError(null)
    inFlight.current = true
    setSaving(true)
    try {
      await confirmPasswordResetApi({ token, newPassword, confirmPassword })
      setNewPassword('')
      setConfirmPassword('')
      notify.success('Senha redefinida', 'Entre com a nova senha.')
      // A API revoga todos os refresh tokens (tokenVersion); uma sessão em
      // memória aqui ficaria presa até um refresh falho a derrubar mais
      // tarde. `logout` limpa tokens, cache e usuário antes de ir ao login.
      logout()
      navigate('/login', { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.isPasswordResetTokenInvalid) {
        setTokenInvalid(true)
      } else if (error instanceof ApiError && error.code === 'PASSWORD_CONFIRMATION_MISMATCH') {
        setFieldError(PASSWORD_MESSAGES.mismatch)
      } else if (error instanceof ApiError && error.status === 400 && !error.code) {
        // Único 400 sem código no contrato é a validação de tamanho.
        setFieldError(PASSWORD_MESSAGES.tooShort)
      } else {
        notify.error('Redefinir senha', 'Não foi possível salvar a senha. Tente novamente em instantes.')
      }
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-page p-8">
      <div className="w-full max-w-[400px] flex flex-col gap-8">
        <header>
          <h1 className="text-4xl font-bold tracking-tighter text-text-base mb-2">Crie uma nova senha</h1>
        </header>
        {tokenInvalid ? (
          <div role="alert" className="flex flex-col gap-4">
            <p className="font-semibold text-text-base">Este link expirou ou já foi usado.</p>
            <Link to="/esqueci-senha" className="font-bold text-primary hover:underline">Pedir um novo link</Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <label htmlFor="reset-new" className="text-[11px] font-bold uppercase tracking-[3px] text-primary">Nova senha</label>
            <div className="flex items-center border-b-2 border-border focus-within:border-primary pb-4 -mt-4">
              <KeyRound size={20} className="text-text-muted mr-4" />
              <input id="reset-new" type="password" autoComplete="new-password" value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full text-lg outline-none bg-transparent text-text-base font-semibold" />
            </div>
            <label htmlFor="reset-confirm" className="text-[11px] font-bold uppercase tracking-[3px] text-primary">Confirmar nova senha</label>
            <div className="flex items-center border-b-2 border-border focus-within:border-primary pb-4 -mt-4">
              <KeyRound size={20} className="text-text-muted mr-4" />
              <input id="reset-confirm" type="password" autoComplete="new-password" value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full text-lg outline-none bg-transparent text-text-base font-semibold" />
            </div>
            {fieldError && <p role="alert" className="text-sm font-semibold text-red-500">{fieldError}</p>}
            <button type="submit" disabled={saving}
              className="w-full bg-primary hover:bg-primary-hover disabled:opacity-60 text-white h-16 rounded-xl font-bold text-lg">
              Salvar nova senha
            </button>
          </form>
        )}
        <Link to="/login" className="self-center text-sm font-bold text-text-muted hover:text-primary">Voltar ao login</Link>
      </div>
    </div>
  )
}
