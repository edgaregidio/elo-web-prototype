import { Link } from 'react-router-dom'
import { useAuth } from '../context/use-auth'
import { usePermission } from '../hooks/use-permission'
import { getFirstAllowedRoute } from '../permissions/first-allowed-route'
import { usePartnerArea } from '../permissions/use-partner-area'
import { AuthPageShell } from './AuthPageShell'
import { AuthSubmitButton } from './form'

/** O que há nesta aba que impede redefinir pelo link. */
export type OpenSessionKind = 'session' | 'pending'

/**
 * `/redefinir-senha#<token>` com sessão (ou troca pendente) aberta nesta aba:
 * diz o que está aberto e oferece sair, sem perder o token do fragmento (ver
 * `ResetPasswordRoute`).
 */
export function SignedInResetNotice({ kind }: { kind: OpenSessionKind }) {
  const { user, logout, cancelPasswordChange } = useAuth()
  const { hasPermission } = usePermission()
  const partnerArea = usePartnerArea()
  // Primeiro valor não vazio (string vazia não identifica ninguém). PP-250: o
  // e-mail é a identidade; o `login` só numa conta legada.
  const who = [user?.email, user?.login, user?.name].find((value) => value?.trim()) ?? 'outra conta'
  // Sair da sessão desta aba é logout da conta. A troca pendente vive em
  // memória: descartá-la não toca o storage.
  const notice = {
    session: {
      message: `Você está conectado como ${who}.`,
      signOut: logout,
      back: { to: getFirstAllowedRoute(hasPermission, { partnerArea }), label: 'Voltar ao painel' },
    },
    pending: {
      message: 'Há uma troca de senha obrigatória em andamento nesta aba.',
      signOut: cancelPasswordChange,
      back: { to: '/trocar-senha', label: 'Voltar à troca de senha' },
    },
  }[kind]
  return (
    <AuthPageShell title="Redefinir senha">
      <div role="alert" className="flex flex-col gap-6">
        <p className="font-semibold text-text-base">
          {notice.message} Saia para usar este link de redefinição.
        </p>
        <AuthSubmitButton type="button" onClick={notice.signOut}>
          Sair e redefinir a senha
        </AuthSubmitButton>
        <Link
          to={notice.back.to}
          replace
          className="self-center text-sm font-bold text-text-muted hover:text-primary"
        >
          {notice.back.label}
        </Link>
      </div>
    </AuthPageShell>
  )
}
