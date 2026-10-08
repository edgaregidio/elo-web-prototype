import { StatusBadge } from '../../../components/list/StatusBadge'

export const QUANTITATIVE_HINT = 'Brinde sem valor financeiro; não entra no total a pagar'

/** O selo do voucher ou benefício de referência quantitativa (PP-95). */
export function QuantitativeBadge() {
  return (
    <StatusBadge tone="quantitative" label="Referência quantitativa" hint={QUANTITATIVE_HINT} />
  )
}
