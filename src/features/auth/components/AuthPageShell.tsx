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
