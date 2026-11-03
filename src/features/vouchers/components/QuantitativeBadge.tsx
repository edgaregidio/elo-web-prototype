import { StatusBadge } from '../../../components/list/StatusBadge'

export const QUANTITATIVE_HINT = 'Brinde sem valor financeiro; não entra no total a pagar'

/**
 * O texto do voucher ou benefício de referência quantitativa: "Cortesia" em
 * toda a web (decisão do dono, 31/10), o mesmo da PP-320 e do `PartnerAccount`;
 * "referência quantitativa" fica só como nome do conceito.
 */
export const COURTESY_LABEL = 'Cortesia'

/** O selo do voucher ou benefício de referência quantitativa (PP-95). */
export function QuantitativeBadge() {
  return <StatusBadge tone="quantitative" label={COURTESY_LABEL} hint={QUANTITATIVE_HINT} />
}
