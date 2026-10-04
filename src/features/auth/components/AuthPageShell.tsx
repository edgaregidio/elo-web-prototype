import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface AuthPageShellProps {
  title: string
  subtitle?: ReactNode
  children: ReactNode
  /** Mostra "Voltar ao login" no rodapé. */
  backToLogin?: boolean
}

/**
 * Moldura das telas de senha fora do painel (esqueci, redefinir, troca
 * obrigatória, aviso de sessão aberta): coluna central de 400 px com título,
 * subtítulo opcional e o conteúdo da tela.
 */
export function AuthPageShell({ title, subtitle, children, backToLogin }: AuthPageShellProps) {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-page p-8">
      <div className="w-full max-w-[400px] flex flex-col gap-8">
        <header>
          <h1 className="text-4xl font-bold tracking-tighter text-text-base mb-2">{title}</h1>
          {subtitle && <p className="text-text-muted font-medium">{subtitle}</p>}
        </header>
        {children}
        {backToLogin && (
          <Link
            to="/login"
            className="self-center text-sm font-bold text-text-muted hover:text-primary"
          >
            Voltar ao login
          </Link>
        )}
      </div>
    </div>
  )
}

/** Mensagem de erro de formulário das telas de senha. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="text-sm font-semibold text-red-500">
      {message}
    </p>
  )
}

/** Botão principal das telas de senha (por padrão, o de envio; desabilitado em voo). */
export function AuthSubmitButton({
  pending = false,
  type = 'submit',
  onClick,
  children,
}: {
  pending?: boolean
  type?: 'submit' | 'button'
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <button
      type={type}
      disabled={pending}
      onClick={onClick}
      className="w-full cursor-pointer bg-primary hover:bg-primary-hover disabled:opacity-60 text-white h-16 rounded-xl font-bold text-lg"
    >
      {children}
    </button>
  )
}
