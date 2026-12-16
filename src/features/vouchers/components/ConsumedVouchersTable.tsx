import { VoucherCode } from './VoucherCode'
import { Fragment, useMemo, type ReactNode } from 'react'
import { BENEFICIARY_KIND_LABELS } from '../../beneficiaries/types/beneficiary.types'
import type { VoucherTotals } from '../api/vouchers-api'
import { VoucherValue } from './VoucherValue'
import { formatQuantitativeCount } from '../voucher-value'
import { groupByDay, isQuantitativeReference } from '../consumed-day-groups'
import type { Voucher } from '../types/voucher.types'
import { TruncatedText } from '../../../components/list/TruncatedText'
import { formatCentsBRL, formatDate } from '../../../lib/format'

const TH_CLASS = 'px-6 py-4 text-[11px] font-semibold uppercase tracking-wider text-text-muted'
const TD_CLASS = 'px-6 py-4 text-sm text-text-base'

/**
 * As colunas que uma tela de extrato pode pedir. O valor não entra aqui: é
 * SEMPRE a última coluna (quando `showValues`), porque o subtotal do dia se
 * alinha embaixo dela.
 */
export type ConsumedVoucherColumnId =
  | 'code'
  | 'issuedAt'
  | 'consumedAt'
  | 'beneficiary'
  | 'beneficiaryKind'
  | 'benefit'
  | 'establishment'

export interface ConsumedVoucherColumn {
  id: ConsumedVoucherColumnId
  label: string
}

function renderCell(id: ConsumedVoucherColumnId, voucher: Voucher): ReactNode {
  switch (id) {
    case 'code':
      // Sem `canConsumeByCode` a API omite o código (PP-593): traço, sem botão de copiar.
      return <VoucherCode code={voucher.code} className="font-semibold" />
    case 'issuedAt':
      return formatDate(voucher.issuedAt)
    case 'consumedAt':
      return voucher.consumedAt ? formatDate(voucher.consumedAt) : '—'
    case 'beneficiary':
      return (
        <TruncatedText
          value={voucher.beneficiary?.name ?? voucher.beneficiaryName ?? '—'}
          className="font-bold"
        />
      )
    case 'beneficiaryKind':
      // Um tipo que esta versão não conhece também cai no traço, nunca em célula vazia.
      return (voucher.beneficiaryKind && BENEFICIARY_KIND_LABELS[voucher.beneficiaryKind]) || '—'
    case 'benefit':
      return (
        <TruncatedText
          value={voucher.benefit?.name ?? voucher.benefitName ?? '—'}
          className="font-bold"
        />
      )
    case 'establishment':
      return (
        <TruncatedText
          value={voucher.establishment?.name ?? voucher.establishmentName ?? '—'}
          className="font-bold"
        />
      )
  }
}

const CELL_CLASS: Record<ConsumedVoucherColumnId, string> = {
  code: `${TD_CLASS} font-mono font-semibold`,
  issuedAt: `${TD_CLASS} text-text-muted`,
  consumedAt: `${TD_CLASS} text-text-muted`,
  beneficiary: TD_CLASS,
  beneficiaryKind: `${TD_CLASS} text-text-muted`,
  benefit: TD_CLASS,
  establishment: TD_CLASS,
}

function VoucherRow({
  voucher,
  columns,
  showValues,
  dimmed,
}: {
  voucher: Voucher
  columns: readonly ConsumedVoucherColumn[]
  showValues: boolean
  dimmed?: boolean
}) {
  const quantitative = isQuantitativeReference(voucher)
  return (
    <tr
      data-slot={quantitative ? 'quantitative-row' : 'voucher-row'}
      className={`hover:bg-primary/5 transition-colors ${
        quantitative ? 'bg-quantitative/5 shadow-[inset_4px_0_0_var(--color-quantitative)]' : ''
      } ${dimmed ? 'opacity-70' : ''}`}
    >
      {columns.map((column) => (
        <td key={column.id} className={CELL_CLASS[column.id]}>
          {renderCell(column.id, voucher)}
        </td>
      ))}
      {showValues && (
        <td className={`${TD_CLASS} font-bold text-right`}>
          {/* PP-95: quantitativo é "—" com o selo, nunca R$. */}
          <VoucherValue voucher={voucher} />
        </td>
      )}
    </tr>
  )
}

/**
 * A contagem do rodapé: "N vouchers · Q quantitativos" (PP-95). `totals.count`
 * da API INCLUI os quantitativos, então N os desconta — N e Q não se
 * sobrepõem, como no extrato mensal. A parte Q só aparece com Q > 0.
 */
function footerCountLabel(totals: VoucherTotals | undefined): string {
  if (!totals) return '— vouchers'
  const quantitative = totals.quantitativeCount ?? 0
  const financial = totals.count - quantitative
  const vouchers = `${financial.toLocaleString('pt-BR')} ${financial === 1 ? 'voucher' : 'vouchers'}`
  const quantitativeLabel = formatQuantitativeCount(quantitative)
  return quantitativeLabel ? `${vouchers} · ${quantitativeLabel}` : vouchers
}

/** Recorte só de quantitativos: o total vira "—", nunca "R$ 0,00" (PP-95). */
function onlyQuantitative(totals: VoucherTotals): boolean {
  return totals.count > 0 && totals.count === (totals.quantitativeCount ?? 0)
}

export interface ConsumedVouchersTableProps {
  /** As linhas DA PÁGINA, na ordem do servidor (`consumedAt`). */
  items: Voucher[]
  /** `totals` da listagem — do recorte INTEIRO, nunca a soma da página. */
  totals?: VoucherTotals
  /** Posição da página no recorte, para marcar os dias cortados na borda. */
  offset: number
  total: number
  isPending: boolean
  columns: readonly ConsumedVoucherColumn[]
  emptyMessage: string
  /** Rótulo do rodapé, antes da contagem — ex.: "Total do recorte". */
  totalLabel: string
  /**
   * Mostra a coluna Valor, os subtotais do dia e a soma do rodapé. Sem a
   * permissão de ver totais monetários (`canViewMonetaryTotals`) o chamador
   * passa false: a tabela fica só com a contagem.
   */
  showValues?: boolean
}

/**
 * A tabela de vouchers no formato de extrato bancário: agrupada por dia de
 * uso no fuso do negócio, subtotal por dia, vouchers sem data à parte e
 * rodapé com o total do recorte vindo da API. Compartilhada entre o extrato
 * detalhado (multi-parceiro) e a página do extrato mensal (um parceiro, um
 * mês) para que as duas não possam divergir no agrupamento.
 */
export function ConsumedVouchersTable({
  items,
  totals,
  offset,
  total,
  isPending,
  columns,
  emptyMessage,
  totalLabel,
  showValues = true,
}: ConsumedVouchersTableProps) {
  const { groups, undated } = useMemo(
    () => groupByDay(items, { offset, total }),
    [items, offset, total],
  )

  const showFooter = !isPending && items.length > 0
  const columnCount = columns.length + (showValues ? 1 : 0)

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left">
          <thead className="bg-card/60 border-b border-border/60">
            <tr>
              {columns.map((column) => (
                <th key={column.id} className={TH_CLASS}>
                  {column.label}
                </th>
              ))}
              {showValues && <th className={`${TH_CLASS} text-right`}>Valor</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50 bg-surface">
            {isPending ? (
              Array.from({ length: 6 }, (_, i) => (
                <tr key={i} data-slot="skeleton-row">
                  {Array.from({ length: columnCount }, (_col, j) => (
                    <td key={j} className="px-6 py-5">
                      <div className="h-4 rounded-lg bg-border/60 animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <>
                {groups.map((group) => (
                  <Fragment key={group.key}>
                    {group.rows.map((voucher) => (
                      <VoucherRow
                        key={voucher.id}
                        voucher={voucher}
                        columns={columns}
                        showValues={showValues}
                      />
                    ))}
                    {showValues && (
                      <tr data-slot="day-subtotal" className="bg-surface">
                        <td
                          colSpan={columns.length}
                          className="px-6 py-2 text-xs font-semibold text-text-muted uppercase tracking-wide"
                        >
                          Subtotal do dia {group.label}
                          {group.partial && (
                            <span className="ml-2 font-bold text-text-muted/80 normal-case tracking-normal">
                              (parcial — continua em outra página)
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-2 text-xs font-semibold text-text-base text-right">
                          {/* Dia só de quantitativos: "—", nunca "R$ 0,00" (PP-95). */}
                          {group.rows.every(isQuantitativeReference)
                            ? '—'
                            : formatCentsBRL(group.subtotalCents)}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {undated.map((voucher) => (
                  <VoucherRow
                    key={voucher.id}
                    voucher={voucher}
                    columns={columns}
                    showValues={showValues}
                    dimmed
                  />
                ))}
              </>
            )}
          </tbody>
        </table>
        {!isPending && items.length === 0 && (
          <p className="p-10 text-center text-sm font-bold text-text-muted">{emptyMessage}</p>
        )}
      </div>

      {showFooter && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-border px-6 py-5 bg-surface">
          <div />
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              {totalLabel} ({footerCountLabel(totals)})
            </p>
            {showValues && (
              <p className="text-2xl font-bold text-text-base">
                {totals?.sumCents !== undefined && !onlyQuantitative(totals)
                  ? formatCentsBRL(totals.sumCents)
                  : '—'}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
