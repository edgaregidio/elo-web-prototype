import { PhoneForm } from '../../features/account-settings/components/PhoneForm'
import { useAuth } from '../../features/auth/context/use-auth'

/** Seção "Dados pessoais" do painel (PP-747): o telefone de contato da própria conta. */
export function PersonalDataSection() {
  const { user } = useAuth()
  // `key`: o campo recomeça do telefone salvo quando o perfil é relido.
  return <PhoneForm key={user?.phone ?? 'sem-telefone'} />
}
