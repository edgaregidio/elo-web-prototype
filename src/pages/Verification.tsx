import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Cpu, Printer, Scissors, Search, ShieldCheck, X, XCircle } from 'lucide-react'
import { getVoucher } from '../features/vouchers/api/vouchers-api'
import { QuantitativeBadge } from '../features/vouchers/components/QuantitativeBadge'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { VOUCHER_CANCEL_REASON_LABELS } from '../features/vouchers/voucher-status'
import { PageHeader } from '../components/@core/PageHeader'
import { usePermission } from '../features/auth/hooks/use-permission'
import { formatVoucherValue, isQuantitativeVoucher } from '../features/vouchers/voucher-value'

export function Verification() {
  const { can } = usePermission()
  const [searchCode, setSearchCode] = useState('')
  const [validationResult, setValidationResult] = useState<Voucher | null>(null)
  const [isPrinting, setIsPrinting] = useState(false)
  const [showTicket, setShowTicket] = useState(false)
  const [isZoomed, setIsZoomed] = useState(false)
  const [error, setError] = useState(false)

  const isAndroid =
    typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().indexOf('android') > -1

  const voucherMutation = useMutation({
    mutationFn: (code: string) => getVoucher(code),
    // Erro tratado localmente (card "Inexistente" inline) — evita toast
    // dobrado com o default global do `MutationCache` (design.md, D6).
    meta: { skipGlobalErrorToast: true },
    onSuccess: (data) => {
      setValidationResult(data)
      setError(false)
      setIsPrinting(false)
      setShowTicket(true)
      setTimeout(() => {
        setIsZoomed(true)
      }, 1500)
    },
    onError: () => {
      setValidationResult(null)
      setError(true)
      setIsPrinting(false)
      setShowTicket(true)
      setTimeout(() => {
        setIsZoomed(true)
      }, 1500)
    },
  })

  const handleReset = () => {
    setIsZoomed(false)
    setShowTicket(false)
    setSearchCode('')
    setValidationResult(null)
    setError(false)
  }

  const handleValidate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!searchCode.trim()) return

    setIsPrinting(true)
    setShowTicket(false)
    setIsZoomed(false)

    voucherMutation.mutate(searchCode.trim().toUpperCase())
  }

  useEffect(() => {
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleReset()
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [])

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

      {isZoomed && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-40" onClick={handleReset} />
      )}

      <div className="relative max-w-2xl mx-auto w-full md:px-0">
        <div
          className={`relative bg-slate-800 border-b-[12px] border-slate-900 rounded-t-[40px] p-6 md:p-12 flex flex-col items-center text-center w-full shadow-2xl z-10 transition-all duration-500 ${isZoomed ? 'opacity-20 scale-90' : 'opacity-100'}`}
        >
          <div className="w-full bg-slate-950 rounded-lg mb-8 border-2 border-slate-700 font-mono text-primary flex items-center justify-center min-h-[110px] shadow-[inset_0_2px_15px_rgba(0,0,0,1)] relative overflow-hidden group">
            <div className="absolute w-full h-[2px] bg-primary/20 top-0 left-0 animate-scanner z-20 shadow-[0_0_15px_var(--primary)]" />
            <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.03),rgba(0,255,0,0.01),rgba(0,0,255,0.03))] bg-[length:100%_4px,3px_100%] z-10" />

            {isPrinting ? (
              <div className="flex flex-col items-center gap-2 text-primary font-bold z-30">
                <Printer className="animate-bounce" size={28} />
                <div className="overflow-hidden whitespace-nowrap border-r-4 border-primary animate-typing tracking-tighter uppercase text-[13px]">
                  Consultando Voucher...
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1 z-30 relative">
                <Cpu size={16} className="text-primary animate-pulse mb-1" />
                <span className="tracking-[0.5em] uppercase font-black text-[9px] text-primary/60">
                  MAQUININHA BRINDE GAV
                </span>
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 bg-primary rounded-full animate-ping" />
                  <span className="tracking-[0.15em] uppercase font-black text-[12px] text-primary drop-shadow-[0_0_8px_rgba(var(--primary-rgb),0.8)]">
                    Pronto para Verificar
                  </span>
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={handleValidate}
            className="w-full flex flex-col sm:flex-row gap-3 relative z-10 text-left"
          >
            <div className="relative flex-1">
              <Search
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"
                size={18}
              />
              <input
                type="text"
                disabled={isPrinting || isZoomed}
                value={searchCode}
                onChange={(e) => setSearchCode(e.target.value.toUpperCase())}
                placeholder="CÓDIGO BRINDE"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl py-4 pl-12 outline-none focus:border-primary transition-all font-mono font-bold tracking-[0.3em] text-base text-white uppercase"
              />
              {searchCode && !isPrinting && (
                <button
                  type="button"
                  onClick={() => setSearchCode('')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white transition-colors"
                >
                  <X size={18} />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={isPrinting || !searchCode || isZoomed}
              className="bg-primary hover:bg-primary-hover disabled:bg-slate-700 text-white px-10 py-4 rounded-xl font-bold transition-all shadow-lg active:scale-95 cursor-pointer"
            >
              ESCANEAR
            </button>
          </form>

          <div className="absolute -bottom-2 w-[92%] h-4 bg-slate-950 rounded-b-xl shadow-[inset_0_4px_10px_rgba(0,0,0,0.8)] border-t-2 border-slate-700 z-15" />
        </div>

        <div
          className={`
          ${
            isZoomed
              ? 'fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 scale-100 sm:scale-125 z-40 p-2'
              : `absolute left-1/2 -translate-x-1/2 top-[calc(100%-8px)] z-0 p-0`
          }
          ${isAndroid && !isZoomed ? 'w-[300px]' : 'w-[340px]'}
          transition-all duration-1000 ease-in-out bg-transparent
          ${!showTicket ? 'hidden' : 'block'}
        `}
        >
          <div
            className={`relative overflow-hidden bg-transparent rounded-b-sm transition-all duration-500 ${isZoomed ? 'max-h-[90vh] overflow-y-auto scrollbar-hide' : 'max-h-none'}`}
          >
            <div className="paper-surface animate-thermal-print shadow-2xl bg-[#fffef0] border-x border-b border-slate-300 p-6 flex flex-col gap-5 relative">
              <button
                onClick={handleReset}
                className="absolute top-2 right-2 p-2 bg-slate-200 hover:bg-slate-300 rounded-full text-slate-800 transition-colors z-[80] cursor-pointer"
                title="Fechar"
              >
                <X size={20} />
              </button>

              <div className="absolute -top-2 left-0 right-0 h-4 bg-[#fffef0] [mask-image:url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMTAiIHZpZXdCb3g9IjAgMCAyMCAxMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMCAxMEwxMCAwTDIwIDEwSDBaIiBmaWxsPSJibGFjayIvPjwvc3ZnPg==')] bg-repeat-x" />

              {error ? (
                <div className="py-8 text-center flex flex-col items-center gap-4 font-bold">
                  <XCircle size={56} className="text-red-600" />
                  <h3 className="font-black text-2xl text-slate-900 uppercase tracking-tighter leading-none">
                    Inexistente
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase border-t border-dashed border-slate-300 pt-4 text-center leading-relaxed">
                    Código não encontrado no sistema GAV.
                  </p>
                </div>
              ) : (
                validationResult && (
                  <div className="flex flex-col gap-5 font-bold text-left">
                    <div className="text-center border-b border-dashed border-slate-300 pb-4">
                      <p className="text-[10px] font-black text-slate-400 tracking-[0.3em] uppercase">
                        GAV Resorts • Recibo
                      </p>
                      <h3
                        className={`text-2xl font-black mt-2 uppercase ${getStatusBadge(validationResult.status).color}`}
                      >
                        {getStatusBadge(validationResult.status).label}
                      </h3>
                    </div>

                    <div className="bg-white border-2 border-dashed border-slate-200 p-4 rounded-lg text-center relative">
                      <Scissors
                        size={14}
                        className="absolute -top-2 left-1/2 -translate-x-1/2 text-slate-300 rotate-90"
                      />
                      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none">
                        Brinde Autorizado
                      </p>
                      <p className="text-xl font-black text-slate-900 mt-2 leading-tight">
                        {validationResult.benefit?.name ??
                          validationResult.benefitName ??
                          formatVoucherValue(validationResult)}
                      </p>
                      {/* Quantitativo: o selo no lugar do valor, nunca "R$ 0,00" (PP-95). */}
                      {isQuantitativeVoucher(validationResult) ? (
                        <div className="mt-2">
                          <QuantitativeBadge />
                        </div>
                      ) : (
                        (validationResult.benefit?.name || validationResult.benefitName) && (
                          <p className="text-xs font-bold text-slate-500 mt-1">
                            {formatVoucherValue(validationResult)}
                          </p>
                        )
                      )}
                    </div>

                    <div className="space-y-4 text-left font-bold">
                      <div>
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none">
                          Beneficiário
                        </p>
                        <p className="text-sm font-bold text-slate-900 uppercase mt-1">
                          {validationResult.beneficiary?.name ??
                            validationResult.beneficiaryName ??
                            'GAV Central'}
                        </p>
                      </div>

                      <div>
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none">
                          Estabelecimento
                        </p>
                        <p className="text-sm font-bold text-slate-900 uppercase mt-1">
                          {validationResult.establishment?.name ??
                            validationResult.establishmentName ??
                            'GAV Central'}
                        </p>
                      </div>

                      {validationResult.cancellation && (
                        // Só motivo curto e data: a justificativa e o código do
                        // voucher substituto não saem desta tela (o código é
                        // credencial).
                        <div>
                          <p className="text-[9px] font-black text-red-600/60 uppercase tracking-widest leading-none">
                            Motivo
                          </p>
                          <p className="text-sm font-bold text-red-600 uppercase mt-1">
                            {VOUCHER_CANCEL_REASON_LABELS[validationResult.cancellation.reason] ??
                              validationResult.cancellation.reason}
                          </p>
                          {validationResult.cancellation.at && (
                            <p className="text-xs font-bold text-red-600/80 mt-1">
                              Cancelado em {formatDate(validationResult.cancellation.at)}
                            </p>
                          )}
                        </div>
                      )}

                      {validationResult.consumedAt && (
                        <div className="flex items-center gap-2">
                          <ShieldCheck size={14} className="text-amber-600" />
                          <div>
                            <p className="text-[9px] font-black uppercase text-amber-600/60 leading-none tracking-widest">
                              Consumido em
                            </p>
                            <p className="text-xs font-black text-amber-600 mt-1 uppercase">
                              {formatDate(validationResult.consumedAt)}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-4 font-bold pt-2 border-t border-dashed border-slate-200">
                        <div>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
                            Benefício
                          </p>
                          <p className="text-[11px] font-bold text-slate-800 uppercase mt-1 truncate">
                            {validationResult.benefit?.name ??
                              validationResult.benefitName ??
                              'Benefício'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
                            Código Voucher
                          </p>
                          <p className="text-[11px] font-mono font-bold text-slate-800 uppercase mt-1 truncate">
                            {validationResult.code}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-dashed border-slate-300 text-center font-bold">
                      <div className="grid grid-cols-1 gap-2 mb-4 px-1">
                        <div className="flex justify-between text-[9px] font-bold text-slate-400 uppercase">
                          <span>Emissão:</span>
                          <span className="text-slate-800">
                            {formatDate(validationResult.issuedAt)}
                          </span>
                        </div>

                        <div className="flex justify-between text-[9px] font-bold text-slate-400 uppercase">
                          <span>Expiração:</span>
                          <span className="text-red-500">
                            {formatDate(validationResult.expiresAt)}
                          </span>
                        </div>
                      </div>

                      <div className="h-10 w-full bg-[repeating-linear-gradient(90deg,#000,#000_1px,transparent_1px,transparent_4px)] opacity-10 mb-2" />
                      <p className="font-mono text-[10px] font-bold tracking-[0.4em] text-slate-600 uppercase">
                        {validationResult.code}
                      </p>
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes thermal-print { 0% { transform: translateY(-100%); } 100% { transform: translateY(0); } }
        .animate-thermal-print { animation: thermal-print 1.5s cubic-bezier(0.2, 0, 0.4, 1) forwards; }
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
        
        /* ANIMAÇÃO DE SCANNER LCD */
        @keyframes scanner {
          0% { top: 0; opacity: 0; }
          10% { opacity: 1; }
          90% { opacity: 1; }
          100% { top: 100%; opacity: 0; }
        }
        .animate-scanner {
          animation: scanner 3s linear infinite;
        }

        /* DIGITAÇÃO LCD */
        @keyframes typing { from { width: 0 } to { width: 100% } }
        .animate-typing {
          display: inline-block;
          overflow: hidden;
          border-right: .15em solid orange;
          white-space: nowrap;
          animation: typing 1.5s steps(20, end) infinite;
        }
      `}</style>
    </div>
  )
}
