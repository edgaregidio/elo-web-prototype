import { PageHeader } from '../../components/@core/PageHeader'
import { useAuth } from '../../features/auth/context/use-auth'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { MonthCards } from '../../features/partner-area/home/MonthCards'

/**
 * Início da área do parceiro (PP-526): por enquanto só o ponto de chegada da
 * conta de estabelecimento. O nome vem do `/auth/me`; antes dele (usuário lido
 * do token) não há nome, e o título cai no genérico.
 */
export function PartnerHome() {
  const { user } = useAuth()
  const establishmentName = user?.establishment?.name?.trim()

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: PARTNER_HOME }]}
        title={establishmentName || 'Área do parceiro'}
        subtitle="Bem-vindo à área do parceiro."
      />
      <MonthCards />
    </div>
  )
}
