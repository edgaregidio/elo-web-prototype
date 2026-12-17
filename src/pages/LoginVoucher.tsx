import React, { useState } from 'react'
import { ArrowRight, KeyRound } from 'lucide-react'
import { PasswordInput } from '../components/common/PasswordInput'
import { EmailField } from '../features/auth/components/EmailField'
import { emailFieldError } from '../features/auth/components/email-field-rule'
import { FormError } from '../features/auth/components/form'
import { Link } from 'react-router-dom'
import { notify } from '../components/@core/CustomToast'
import { useAuth } from '../features/auth/context/use-auth'
import { SessionEndNotices } from '../features/auth/components/SessionEndNotices'
import { useSessionEndNoticeQueue } from '../features/auth/hooks/use-session-end-notice-queue'
import { PASSWORD_MESSAGES, SessionEndedError } from '../features/auth/password-rules'
import { ApiError } from '../lib/api/api-error'

export function LoginVoucher() {
  const {
    login,
    isLoggingIn,
    sessionNotice,
    restoreFailed,
    retrySessionRestore,
    dismissRestoreNotice,
  } = useAuth()
  const queuedNotices = useSessionEndNoticeQueue()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldMessage, setFieldMessage] = useState<string | null>(null)

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const invalid = emailFieldError(email)
    if (invalid) {
      setFieldMessage(invalid)
      return
    }
    setFieldMessage(null)

    // O aviso de sessão encerrada some sozinho: `login()` o limpa ao começar;
    // os da fila, já mostrados, saem junto.
    queuedNotices.clear()
    try {
      // PP-250: o e-mail é a credencial (`email`, não mais `login`). Só as
      // pontas saem (o campo é `type="text"`, ver `EmailField`); a caixa
      // vai como digitada — quem a ignora é a API.
      const outcome = await login({
        email: email.trim(),
        password,
      })

      // Com troca pendente, o `PendingPasswordChangeGate` manda para
      // `/trocar-senha` sozinho.
      if (outcome === 'session') {
        notify.success('Acesso autorizado!', 'Bem-vindo ao portal Voucher.')
      }
    } catch (error) {
      // A sessão acabou enquanto o /auth/me segurava a entrada: o aviso do
      // login (sessão expirada) já explica; um toast de falha seria ruído.
      if (error instanceof SessionEndedError) return
      const description =
        error instanceof ApiError && error.isTemporaryPasswordExpired
          ? PASSWORD_MESSAGES.temporaryExpired
          : error instanceof ApiError && error.isUnauthorized
            ? 'Verifique o e-mail e a senha informados.'
            : 'Não foi possível entrar. Tente novamente em instantes.'

      notify.error('Falha ao entrar', description)
    }
  }

  return (
    <div className="h-screen w-full flex overflow-hidden font-sans bg-page transition-colors">
      <div className="hidden lg:flex w-1/2 bg-gradient-to-br from-[#820AD1] to-[#4c067a] p-24 flex-col justify-between text-white relative">
        <div className="absolute top-10 left-10 opacity-20 text-4xl font-light">+</div>
        <div className="absolute bottom-20 right-20 w-32 h-32 border border-white/10 rounded-full animate-pulse"></div>
        <div className="z-10">
          <img
            src="/icon-voucher-white.svg"
            className="w-20 h-20 mb-12 object-contain"
            alt="Logo GAV Resorts"
          />
          <h2 className="text-6xl font-bold tracking-tighter mb-6 leading-tight">
            Bem-vindo <br /> de volta!
          </h2>
          <p className="text-xl text-white/70 max-w-md font-medium leading-relaxed">
            Acesse o portal ADM para gerenciar parceiros e verificar vouchers da GAV Resorts.
          </p>
        </div>
        <div className="z-10">
          <p className="text-sm font-bold tracking-[6px] uppercase opacity-50">Powered by PAGANA</p>
        </div>
      </div>

      <div className="w-full lg:w-1/2 flex flex-col items-center justify-center p-8 md:p-24 bg-page">
        <div className="w-full max-w-[400px] flex flex-col gap-12">
          <header className="lg:hidden flex flex-col gap-6 mb-4">
            <img
              src="/icon-voucher-purple.png"
              className="w-14 h-14 object-contain"
              alt="Logo Mobile"
            />
            <h1 className="text-4xl font-bold tracking-tighter text-text-base">Entrar no Portal</h1>
          </header>

          <header className="hidden lg:block">
            <h1 className="text-5xl font-bold tracking-tighter text-text-base mb-2">Login</h1>
            <p className="text-text-muted font-medium">
              Informe seu e-mail e a senha para acessar o portal.
            </p>
          </header>

          <SessionEndNotices
            current={sessionNotice}
            onDismissCurrent={dismissRestoreNotice}
            queued={queuedNotices.notices}
            onDismissQueued={queuedNotices.dismiss}
            restoreFailed={restoreFailed}
            onRetry={retrySessionRestore}
          />

          <form noValidate onSubmit={handleLogin} className="flex flex-col gap-10">
            <EmailField
              id="login-email"
              value={email}
              onChange={(value) => {
                setEmail(value)
                setFieldMessage(null)
              }}
              placeholder="seuemail@empresa.com.br"
            />
            <FormError message={fieldMessage} />

            <div className="flex flex-col gap-4 group">
              <label
                htmlFor="login-password"
                className="text-[11px] font-semibold uppercase tracking-[3px] text-primary ml-1"
              >
                Senha
              </label>
              <div className="flex items-center border-b-2 border-border group-focus-within:border-primary transition-all pb-4">
                <KeyRound
                  size={20}
                  className="text-text-muted mr-4 group-focus-within:text-primary transition-colors"
                />
                <PasswordInput
                  required
                  id="login-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  name="password"
                  autoComplete="current-password"
                  iconSize={20}
                  placeholder="Digite sua senha"
                  className="w-full text-lg outline-none bg-transparent text-text-base font-semibold placeholder:text-text-muted/20"
                />
              </div>
            </div>

            <Link
              to="/esqueci-senha"
              className="self-end -mt-6 text-sm font-semibold text-primary hover:underline"
            >
              Esqueci minha senha
            </Link>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full cursor-pointer bg-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-45 text-white h-14 rounded-xl font-semibold text-base flex items-center justify-center gap-3 transition-colors active:scale-[0.99]"
            >
              {isLoggingIn ? 'ENTRANDO...' : 'ENTRAR NO SISTEMA'}
              <ArrowRight size={22} />
            </button>
          </form>

          <footer className="lg:hidden flex flex-col items-center mt-8">
            <p className="text-[10px] font-bold tracking-[5px] uppercase text-text-muted/50">
              Powered by PAGANA
            </p>
          </footer>
        </div>
      </div>
    </div>
  )
}
