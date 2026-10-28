import { useCallback, useState } from 'react'
import { PageHeader } from '../../components/@core/PageHeader'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { QrInput } from '../../features/validation/components/QrInput'
import { ValidationResult } from '../../features/validation/components/ValidationResult'
import { useReadVoucher } from '../../features/validation/hooks/use-read-voucher'
import type { ReadVoucherResult, ScanInput } from '../../features/validation/types/validation.types'

/**
 * `/parceiro/validar` (PP-611): leitura do QR com a pistola. O resultado da
 * leitura vira o `ValidationResult` (PP-616), sem nova chamada à API. A
 * conferência/"Concluir entrega" é do PP-618: até lá o botão não é ligado.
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
      {result && <ValidationResult result={result} onRetry={() => setResult(null)} />}
    </div>
  )
}
