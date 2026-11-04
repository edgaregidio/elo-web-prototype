import { PageHeader } from '../../components/@core/PageHeader'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'

/**
 * Tela provisória das rotas `/parceiro/*` (PP-535): ocupa o lugar das telas
 * reais, que chegam nos cards seguintes do PP-509. Só existe para a guarda e o
 * menu terem para onde apontar.
 */
export function PartnerPlaceholder({ title }: { title: string }) {
  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: PARTNER_HOME }, { label: title }]}
        title={title}
        subtitle="Esta tela ainda está em construção."
      />
    </div>
  )
}
