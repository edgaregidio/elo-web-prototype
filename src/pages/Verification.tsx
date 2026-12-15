import { useState } from 'react'
import { Scissors, ShieldCheck, XCircle } from 'lucide-react'
import { getVoucher } from '../features/vouchers/api/vouchers-api'
import { CodeLookup } from '../features/validation/components/CodeLookup'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { VOUCHER_CANCEL_REASON_LABELS } from '../features/vouchers/voucher-status'
import { QuantitativeBadge } from '../features/vouchers/components/QuantitativeBadge'
import { VoucherCode } from '../features/vouchers/components/VoucherCode'
import { PageHeader } from '../components/@core/PageHeader'
import { usePermission } from '../features/auth/hooks/use-permission'
import { formatVoucherValue, isQuantitativeVoucher } from '../features/vouchers/voucher-value'

const formatDate = (isoString?: string | null) => {
  if (!isoString) return 'N/A'
  return new Date(isoString).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

const getStatusBadge = (status: Voucher['status']) => {
  switch (status) {
    case 'AVAILABLE':
    case 'ISSUED':
      return { label: 'Disponível', color: 'text-green-600' }
    case 'VALIDATED':
    case 'CONSUMED':
      return { label: 'Consumido', color: 'text-amber-600' }
    case 'EXPIRED':
      return { label: 'Expirado', color: 'text-red-600' }
    case 'CANCELLED':
      return { label: 'Cancelado', color: 'text-red-600' }
    case 'BLOCKED':
      return { label: 'Bloqueado', color: 'text-red-600' }
    default:
      return { label: status, color: 'text-slate-600' }
  }
}

function VoucherTicketError() {
  return (
    <div className="py-8 text-center flex flex-col items-center gap-4 font-bold">
      <XCircle size={56} className="text-red-600" />
      <h3 className="font-bold text-2xl text-slate-900 uppercase tracking-tighter leading-none">
        Inexistente
      </h3>
      <p className="text-[10px] font-bold text-slate-500 uppercase border-t border-dashed border-slate-300 pt-4 text-center leading-relaxed">
        Código não encontrado no sistema GAV.
      </p>
    </div>
  )
}

function VoucherTicket({ voucher }: { voucher: Voucher }) {
  return (
    <div className="flex flex-col gap-5 font-bold text-left">
      <div className="text-center border-b border-dashed border-slate-300 pb-4">
        <p className="text-[10px] font-semibold text-slate-400 tracking-[0.3em] uppercase">
          GAV Resorts • Recibo
        </p>
        <h3
          className={`text-2xl font-bold mt-2 uppercase ${getStatusBadge(voucher.status).color}`}
        >
          {getStatusBadge(voucher.status).label}
        </h3>
      </div>

      <div className="bg-white border-2 border-dashed border-slate-200 p-4 rounded-lg text-center relative">
        <Scissors
          size={14}
          className="absolute -top-2 left-1/2 -translate-x-1/2 text-slate-300 rotate-90"
        />
        <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider leading-none">
          Brinde Autorizado
        </p>
        <p className="text-xl font-semibold text-slate-900 mt-2 leading-tight">
          {voucher.benefit?.name ?? voucher.benefitName ?? formatVoucherValue(voucher)}
        </p>
        {/* Quantitativo: o selo no lugar do valor, nunca "R$ 0,00" (PP-95). */}
        {isQuantitativeVoucher(voucher) ? (
          <div className="mt-2">
            <QuantitativeBadge />
          </div>
        ) : (
          (voucher.benefit?.name || voucher.benefitName) && (
            <p className="text-xs font-bold text-slate-500 mt-1">{formatVoucherValue(voucher)}</p>
          )
        )}
      </div>

      <div className="space-y-4 text-left font-bold">
        <div>
          <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider leading-none">
            Beneficiário
          </p>
          <p className="text-sm font-bold text-slate-900 uppercase mt-1">
            {voucher.beneficiary?.name ?? voucher.beneficiaryName ?? 'GAV Central'}
          </p>
        </div>

        <div>
          <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider leading-none">
            Estabelecimento
          </p>
          <p className="text-sm font-bold text-slate-900 uppercase mt-1">
            {voucher.establishment?.name ?? voucher.establishmentName ?? 'GAV Central'}
          </p>
        </div>

        {voucher.cancellation && (
          // Só motivo curto e data: a justificativa e o código do
          // voucher substituto não saem desta tela (o código é
          // credencial).
          <div>
            <p className="text-[9px] font-semibold text-red-600/60 uppercase tracking-wider leading-none">
              Motivo
            </p>
            <p className="text-sm font-bold text-red-600 uppercase mt-1">
              {VOUCHER_CANCEL_REASON_LABELS[voucher.cancellation.reason] ??
                voucher.cancellation.reason}
            </p>
            {voucher.cancellation.at && (
              <p className="text-xs font-bold text-red-600/80 mt-1">
                Cancelado em {formatDate(voucher.cancellation.at)}
              </p>
            )}
          </div>
        )}

        {voucher.consumedAt && (
          <div className="flex items-center gap-2">
            <ShieldCheck size={14} className="text-amber-600" />
            <div>
              <p className="text-[9px] font-semibold uppercase text-amber-600/60 leading-none tracking-widest">
                Consumido em
              </p>
              <p className="text-xs font-semibold text-amber-600 mt-1 uppercase">
                {formatDate(voucher.consumedAt)}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 font-bold pt-2 border-t border-dashed border-slate-200">
          <div>
            <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider">
              Benefício
            </p>
            <p className="text-[11px] font-bold text-slate-800 uppercase mt-1 truncate">
              {voucher.benefit?.name ?? voucher.benefitName ?? 'Benefício'}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider">
              Código Voucher
            </p>
            <VoucherCode
              code={voucher.code}
              copyable={false}
              className="block text-[11px] font-bold text-slate-800 uppercase mt-1 truncate"
            />
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-dashed border-slate-300 text-center font-bold">
        <div className="grid grid-cols-1 gap-2 mb-4 px-1">
          <div className="flex justify-between text-[9px] font-bold text-slate-400 uppercase">
            <span>Emissão:</span>
            <span className="text-slate-800">{formatDate(voucher.issuedAt)}</span>
          </div>

          <div className="flex justify-between text-[9px] font-bold text-slate-400 uppercase">
            <span>Expiração:</span>
            <span className="text-red-500">{formatDate(voucher.expiresAt)}</span>
          </div>
        </div>

        <div className="h-10 w-full bg-[repeating-linear-gradient(90deg,#000,#000_1px,transparent_1px,transparent_4px)] opacity-10 mb-2" />
        <VoucherCode
          code={voucher.code}
          copyable={false}
          className="block text-[10px] font-bold tracking-[0.4em] text-slate-600 uppercase"
        />
      </div>
    </div>
  )
}

export function Verification() {
  const { can } = usePermission()
  const [isZoomed, setIsZoomed] = useState(false)

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in duration-500 pb-20 relative">
      <div
        className={`${isZoomed ? 'opacity-10' : 'opacity-100'} transition-opacity duration-500 text-left px-4 md:px-0`}
      >
        <PageHeader
          breadcrumb={[
            { label: 'Início', to: '/' },
            { label: 'Vouchers', to: can('canReadQrCodeAndCode') ? '/vouchers' : undefined },
            { label: 'Consultar' },
          ]}
          title="Consultar voucher"
          subtitle="Verificação dos vouchers da GAV Resorts."
        />
      </div>

      <CodeLookup
        search={getVoucher}
        renderResult={(voucher) => <VoucherTicket voucher={voucher} />}
        renderError={() => <VoucherTicketError />}
        onZoomedChange={setIsZoomed}
      />
    </div>
  )
}
