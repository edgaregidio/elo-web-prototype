import { BeneficiaryList } from '../../features/beneficiaries/components/BeneficiaryList'
import { BENEFICIARY_LIST_PRESETS } from '../../features/beneficiaries/components/beneficiary-list-presets'

export function BrindesFuncionarios() {
  return <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />
}
