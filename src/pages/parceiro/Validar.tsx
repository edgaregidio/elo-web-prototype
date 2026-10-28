import { useCallback, useState } from 'react'
import { PageHeader } from '../../components/@core/PageHeader'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { QrInput } from '../../features/validation/components/QrInput'
import { useReadVoucher } from '../../features/validation/hooks/use-read-voucher'
import type { ReadVoucherResult, ScanInput } from '../../features/validation/types/validation.types'

/**
 * `/parceiro/validar` (PP-611): leitura do QR com a pistola. O resultado da
 * leitura (`SUCCESS` com `voucher_details`, ou recusa) fica aqui; as telas de
 * conferência (PP-614) e de resultado (PP-616) entram no lugar do painel
 * provisório abaixo, sem nova chamada à API.
 */
export function Validar() {
  const { can } = usePermission()
  const { mutateAsync } = useReadVoucher()
  const [result, setResult] = useState<ReadVoucherResult | null>(null)

  const onRead = useCallback(
    async (scan: ScanInput) => {
      setResult(null)
      setResult(await mutateAsync(scan))
    },
    [mutateAsync],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: PARTNER_HOME }, { label: 'Validar voucher' }]}
        title="Validar voucher"
        subtitle="Leia o QR do voucher com a pistola."
      />
      <QrInput canConsumeByCode={can('canConsumeByCode')} onRead={onRead} />
      {result && (
        <section
          role="status"
          data-outcome={result.outcome}
          className="rounded-3xl border border-border bg-card p-6 shadow-sm"
        >
          {result.outcome === 'SUCCESS' && result.voucher_details ? (
            <p className="font-mono font-bold text-text-base">
              {result.voucher_details.benefit?.name}
              {result.voucher_details.code ? ` · ${result.voucher_details.code}` : ''}
            </p>
          ) : (
            <p className="font-mono text-sm text-text-muted">{result.outcome}</p>
          )}
        </section>
      )}
    </div>
  )
}
