import { useState } from 'react'
import { Plus, Ticket } from 'lucide-react'
import { notify } from '../../components/@core/CustomToast'
import type { Beneficiary } from '../../features/beneficiaries/types/beneficiary.types'
import type { HomeWidgetId } from './home-plan'
import { HomeWidgets } from './HomeWidgets'
import { IssueVoucherModal } from '../../features/vouchers/components/IssueVoucherModal'
import type { Voucher } from '../../features/vouchers/types/voucher.types'

/**
 * Bloco Operacional do Início (PP-98/PP-106): botão "Emitir voucher" (o mesmo
 * `IssueVoucherModal` de Vouchers/Beneficiários), emitidos e consumidos da(s)
 * sala(s) no mês, vouchers a vencer em 7 dias e os últimos vouchers da sala —
 * tudo de GET /vouchers, só com `canReadQrCodeAndCode` (I4); o botão
 * de emitir não repete a checagem — `Home` só renderiza este bloco quando
 * `canIssueDirectly` já é verdadeiro (mesma conta), e duplicá-la aqui só
 * arrisca as duas cópias divergirem se uma mudar sem a outra.
 */
export function OperationsBlock({ widgets }: { widgets: HomeWidgetId[] }) {
  const [showIssueModal, setShowIssueModal] = useState(false)

  const handleVoucherIssued = (voucher: Voucher, beneficiary: Beneficiary) => {
    notify.success(
      'Voucher emitido com sucesso!',
      `Voucher #${voucher.code || voucher.id.slice(0, 8)} gerado para ${beneficiary.name}.`,
    )
    setShowIssueModal(false)
  }

  return (
    <section className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-6 shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Ticket className="text-primary" size={20} />
          <h2 className="font-semibold text-lg text-text-base uppercase tracking-tighter">
            Operacional
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setShowIssueModal(true)}
          className="inline-flex items-center gap-2 rounded-2xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover cursor-pointer"
        >
          <Plus size={16} /> Emitir voucher
        </button>
      </header>

      <HomeWidgets block="operations" widgets={widgets} />

      {showIssueModal && (
        <IssueVoucherModal
          onClose={() => setShowIssueModal(false)}
          onIssued={handleVoucherIssued}
        />
      )}
    </section>
  )
}
