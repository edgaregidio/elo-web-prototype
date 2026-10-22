import { Building2, KeyRound, LogOut } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/use-auth'

/**
 * A tela de uma sessão sem vínculo, no lugar de toda rota que exige vínculo
 * (`RequireMembership`), dentro da moldura enxuta do layout (sem menu). A
 * conta logou, mas toda rota fora de `/auth/*` responde 403
 * `NO_ACTIVE_MEMBERSHIP` até um administrador vinculá-la a uma empresa; só o
 * painel (`/meu-painel`, trocar a própria senha — PP-258) abre normalmente.
 */
export function NoActiveMembership() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    // Cabe na moldura enxuta do layout (sem `min-h-screen`: nada de rolagem).
    <div className="w-full flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-10 shadow-2xl text-center flex flex-col items-center gap-6">
        <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
          <Building2 size={32} aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-black tracking-tight text-text-base">Conta sem vínculo</h1>
          <p className="text-text-muted font-medium">
            Sua conta ainda não está vinculada a nenhuma empresa. Peça a um administrador da GAV
            para vinculá-la.
          </p>
          {(user?.email || user?.login) && (
            <p className="text-xs text-text-muted/70 font-semibold">
              Conectado como <span className="font-mono">{user?.email || user?.login}</span>
            </p>
          )}
        </div>

        <Link
          to="/meu-painel/seguranca"
          className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-border text-text-base font-bold py-4 hover:bg-border/40 transition-colors"
        >
          <KeyRound size={18} aria-hidden="true" />
          Trocar minha senha
        </Link>

        <button
          type="button"
          onClick={handleLogout}
          className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-primary hover:bg-primary-hover text-white font-bold py-4 transition-colors cursor-pointer"
        >
          <LogOut size={18} aria-hidden="true" />
          Sair
        </button>
      </div>
    </div>
  )
}
