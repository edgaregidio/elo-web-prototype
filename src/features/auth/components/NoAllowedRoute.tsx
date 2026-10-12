import { LockKeyhole, LogOut } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/use-auth'

/** A signed-in account has a valid session but no route in this web product. */
export function NoAllowedRoute() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-page p-6">
      <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-3xl border border-border bg-card p-10 text-center shadow-2xl">
        <div className="flex size-16 items-center justify-center rounded-full bg-amber-100 text-amber-600">
          <LockKeyhole size={32} aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-black tracking-tight text-text-base">
            Sem acesso à plataforma
          </h1>
          <p className="font-medium text-text-muted">
            Sua conta não possui uma permissão que libere uma rota nesta aplicação.
          </p>
          {(user?.email || user?.login) && (
            <p className="text-xs font-semibold text-text-muted/70">
              Conectado como <span className="font-mono">{user?.email || user?.login}</span>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-4 font-bold text-white transition-colors hover:bg-primary-hover"
        >
          <LogOut size={18} aria-hidden="true" />
          Sair
        </button>
      </div>
    </main>
  )
}
