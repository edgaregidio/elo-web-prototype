import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { PageHeader } from '../../components/@core/PageHeader'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { PARTNER_TODAY_QUERY_KEY } from '../../features/partner/query-keys'
import { ConfirmDelivery } from '../../features/validation/components/ConfirmDelivery'
import { QrInput } from '../../features/validation/components/QrInput'
import { ValidationResult } from '../../features/validation/components/ValidationResult'
import { useReadVoucher } from '../../features/validation/hooks/use-read-voucher'
import { normalizeError, webErrorPresenter } from '../../lib/errors'
import type {
  ReadVoucherDetails,
  ReadVoucherResult,
  ScanInput,
} from '../../features/validation/types/validation.types'

type Step =
  | { kind: 'confirm'; scan: ScanInput; voucher: ReadVoucherDetails }
  | { kind: 'result'; result: ReadVoucherResult }

/**
 * `/parceiro/validar`: leitura do QR com a pistola (PP-611) -> conferência
 * (`ConfirmDelivery`, PP-618) -> baixa -> `ValidationResult` (PP-616). Uma
 * leitura recusada vai direto ao resultado; um `SUCCESS` da leitura abre a
 * conferência, que é quem consome. "Concluir entrega" e "Cancelar" devolvem o
 * foco ao campo.
 */
export function Validar() {
  const { can } = usePermission()
  const queryClient = useQueryClient()
  const { mutateAsync } = useReadVoucher()
  const [step, setStep] = useState<Step | null>(null)
  // Remonta o campo (foco + limpeza) ao fechar a conferência/entrega.
  const [fieldKey, setFieldKey] = useState(0)

  const backToField = useCallback(() => {
    setStep(null)
    setFieldKey((k) => k + 1)
  }, [])

  const onRead = useCallback(
    async (scan: ScanInput) => {
      setStep(null)
      const result = await mutateAsync(scan)
      if (result.outcome !== 'SUCCESS') {
        setStep({ kind: 'result', result })
      } else if (result.voucher_details) {
        setStep({ kind: 'confirm', scan, voucher: result.voucher_details })
      } else {
        // Sem os dados não há o que conferir, e dizer "Brinde validado" sem baixa seria falso.
        webErrorPresenter.present(normalizeError(new Error('READ SUCCESS sem voucher_details')), {
          title: 'Não foi possível ler o voucher',
        })
      }
    },
    [mutateAsync],
  )

  const conclude = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: PARTNER_TODAY_QUERY_KEY })
    backToField()
  }, [queryClient, backToField])

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: PARTNER_HOME }, { label: 'Validar voucher' }]}
        title="Validar voucher"
        subtitle="Leia o QR do voucher com a pistola."
      />
      {step?.kind !== 'confirm' && (
        <QrInput key={fieldKey} canConsumeByCode={can('canConsumeByCode')} onRead={onRead} />
      )}
      {step?.kind === 'confirm' && (
        <ConfirmDelivery
          scan={step.scan}
          voucher={step.voucher}
          onCancel={backToField}
          onResult={(result) => setStep({ kind: 'result', result })}
        />
      )}
      {step?.kind === 'result' && (
        <ValidationResult result={step.result} onRetry={backToField} onConclude={conclude} />
      )}
    </div>
  )
}
