import { StatusBadge } from '../../../components/list/StatusBadge'

/**
 * O valor não sai no voucher entregue ao cliente (`showsValue === false`,
 * PP-156). A central continua vendo o valor; o selo só avisa.
 */
export function ValueHiddenBadge() {
  return (
    <StatusBadge
      tone="slate"
      label="Valor oculto ao cliente"
      hint="O casal ou a empresa não vê este valor no voucher"
    />
  )
}
