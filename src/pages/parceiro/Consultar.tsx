import { PageHeader } from '../../components/@core/PageHeader'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { CodeLookup } from '../../features/validation/components/CodeLookup'
import { ValidationResult } from '../../features/validation/components/ValidationResult'
import { useCheckVoucherByCode } from '../../features/validation/hooks/use-check-voucher-by-code'
import { isVoucherCode, VOUCHER_CODE_LENGTH } from '../../features/validation/voucher-code'

/**
 * `/parceiro/consultar` (PP-672): situação de um voucher pelo código de 6
 * caracteres, sem dar baixa. Só `READ`; o resultado vira o `ValidationResult`
 * em modo consulta (sem "Concluir entrega"). O erro vira toast no hook.
 */
export function Consultar() {
  const { mutateAsync } = useCheckVoucherByCode()

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-20">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: PARTNER_HOME }, { label: 'Consultar voucher' }]}
        title="Consultar voucher"
        subtitle="Veja a situação de um voucher pelo código de 6 caracteres. A consulta não dá baixa."
      />
      <CodeLookup
        search={mutateAsync}
        isValid={isVoucherCode}
        maxLength={VOUCHER_CODE_LENGTH}
        submitLabel="CONSULTAR"
        renderResult={(result, reset) => (
          <ValidationResult lookup result={result} onRetry={reset} />
        )}
      />
    </div>
  )
}
