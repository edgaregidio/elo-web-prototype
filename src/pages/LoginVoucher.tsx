import React, { useState } from 'react'
import { ArrowRight, Eye, EyeOff, KeyRound, Mail } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { useAuth } from '../features/auth/context/use-auth'
import { PASSWORD_MESSAGES, SessionEndedError } from '../features/auth/password-rules'
import { ApiError } from '../lib/api/api-error'

export function LoginVoucher() {
  const { login, isLoggingIn, sessionNotice, restoreFailed, retrySessionRestore } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    // O aviso de sessão encerrada some sozinho: `login()` o limpa ao começar.
    try {
      const outcome = await login({
        login: email.trim().toLowerCase(),
        password,
      })

      // Com troca pendente, `LoginRoute` manda para `/trocar-senha` sozinho.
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
              Informe seu e-mail e senha para acessar o portal.
            </p>
          </header>

          {sessionNotice && (
            <p
              role="alert"
              className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm font-semibold text-amber-700"
            >
              {sessionNotice}
              {restoreFailed && (
                <button
                  type="button"
                  onClick={retrySessionRestore}
                  className="mt-3 block cursor-pointer rounded-lg border border-amber-600/40 px-4 py-2 font-bold text-amber-800 hover:bg-amber-500/10"
                >
                  Tentar de novo
                </button>
              )}
            </p>
          )}

          <form onSubmit={handleLogin} className="flex flex-col gap-10">
            <div className="flex flex-col gap-4 group">
              <label
                htmlFor="login-email"
                className="text-[11px] font-bold uppercase tracking-[3px] text-primary ml-1"
              >
                E-mail
              </label>
              <div className="flex items-center border-b-2 border-border group-focus-within:border-primary transition-all pb-4">
                <Mail
                  size={20}
                  className="text-text-muted mr-4 group-focus-within:text-primary transition-colors"
                />
                <input
                  required
                  id="login-email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="seuemail@empresa.com.br"
                  className="w-full text-lg outline-none bg-transparent text-text-base font-semibold placeholder:text-text-muted/20"
                />
              </div>
            </div>

            <div className="flex flex-col gap-4 group">
              <label
                htmlFor="login-password"
                className="text-[11px] font-bold uppercase tracking-[3px] text-primary ml-1"
              >
                Senha
              </label>
              <div className="flex items-center border-b-2 border-border group-focus-within:border-primary transition-all pb-4">
                <KeyRound
                  size={20}
                  className="text-text-muted mr-4 group-focus-within:text-primary transition-colors"
                />
                <input
                  required
                  id="login-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Digite sua senha"
                  className="w-full text-lg outline-none bg-transparent text-text-base font-semibold placeholder:text-text-muted/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((isVisible) => !isVisible)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={showPassword}
                  className="ml-3 text-text-muted hover:text-primary transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full bg-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60 text-white h-16 rounded-xl font-bold text-lg flex items-center justify-center gap-4 transition-all shadow-lg shadow-primary/20 active:scale-[0.98]"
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
