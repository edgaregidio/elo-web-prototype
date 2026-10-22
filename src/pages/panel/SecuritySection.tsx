import { useState } from 'react'
import { Link } from 'react-router-dom'
import { KeyRound } from 'lucide-react'
import { ChangePasswordWizard } from '../../features/auth/components/ChangePasswordWizard'
import { useAuth } from '../../features/auth/context/use-auth'

/** Seção Segurança do painel (PP-258): card "Senha", com a troca guiada. */
export function SecuritySection() {
  const { noActiveMembership } = useAuth()
  const [editing, setEditing] = useState(false)

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-[28px] border border-border bg-card/40 shadow-sm p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <KeyRound size={18} aria-hidden="true" />
            </div>
            <h2 className="text-sm font-black uppercase tracking-widest text-text-muted">Senha</h2>
          </div>
          {!editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="cursor-pointer rounded-2xl border border-border px-5 py-2.5 text-sm font-black text-text-base hover:border-primary hover:text-primary transition-colors"
            >
              Alterar senha
            </button>
          )}
        </div>

        {editing ? (
          <ChangePasswordWizard onDone={() => setEditing(false)} />
        ) : (
          <p className="text-sm font-medium text-text-muted">••••••••••••</p>
        )}
      </div>

      {/* Sem vínculo, o layout vem sem menu: esta seção dá o caminho de
          volta (para a tela que explica a falta de vínculo). */}
      {noActiveMembership && (
        <Link
          to="/"
          className="self-start text-sm font-bold text-text-muted hover:text-primary"
        >
          Voltar
        </Link>
      )}
    </div>
  )
}
