import { useEffect, useState, type ReactNode } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Cpu, Printer, Search, X } from 'lucide-react'

interface CodeLookupProps<T> {
  /** A busca: recebe o código já aparado e em caixa alta. Rejeita com o erro cru. */
  search: (code: string) => Promise<T>
  /** O conteúdo do ticket quando a busca responde. `reset` fecha o ticket e limpa o campo. */
  renderResult: (data: T, reset: () => void) => ReactNode
  /** O conteúdo do ticket quando a busca falha. Sem ele, o ticket não abre no erro. */
  renderError?: (error: unknown) => ReactNode
  /** Código aceito para enviar. Padrão: qualquer texto não vazio. */
  isValid?: (code: string) => boolean
  maxLength?: number
  placeholder?: string
  /** Texto do botão de enviar. */
  submitLabel?: string
  /** Avisa quando o ticket abre em destaque (a página desbota o cabeçalho). */
  onZoomedChange?: (zoomed: boolean) => void
}

const isFilled = (code: string) => code.length > 0

/**
 * A "maquininha" com o campo de código e o ticket do resultado (extraído de
 * `Verification`, PP-672). Não conhece o voucher: quem usa passa a busca e o
 * conteúdo do ticket. Esc fecha o ticket.
 */
export function CodeLookup<T>({
  search,
  renderResult,
  renderError,
  isValid = isFilled,
  maxLength,
  placeholder = 'CÓDIGO BRINDE',
  submitLabel = 'ESCANEAR',
  onZoomedChange,
}: CodeLookupProps<T>) {
  const [searchCode, setSearchCode] = useState('')
  const [data, setData] = useState<T | undefined>(undefined)
  const [isPrinting, setIsPrinting] = useState(false)
  const [showTicket, setShowTicket] = useState(false)
  const [isZoomed, setIsZoomed] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    onZoomedChange?.(isZoomed)
  }, [isZoomed, onZoomedChange])

  const isAndroid =
    typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().indexOf('android') > -1

  const openTicket = () => {
    setIsPrinting(false)
    setShowTicket(true)
  }

  // O zoom vem 1,5 s depois do ticket abrir; fechar o ticket (Esc, fechar) cancela.
  useEffect(() => {
    if (!showTicket) return
    const timer = setTimeout(() => setIsZoomed(true), 1500)
    return () => clearTimeout(timer)
  }, [showTicket])

  const mutation = useMutation({
    mutationFn: (code: string) => search(code),
    // Erro tratado localmente (ticket de erro inline) — evita toast dobrado
    // com o default global do `MutationCache` (design.md, D6).
    meta: { skipGlobalErrorToast: true },
  })

  const handleReset = () => {
    // `reset()` solta a busca em voo: a resposta tardia não reabre o ticket.
    mutation.reset()
    setIsPrinting(false)
    setIsZoomed(false)
    setShowTicket(false)
    setSearchCode('')
    setData(undefined)
    setError(null)
  }

  const handleValidate = (e: React.FormEvent) => {
    e.preventDefault()
    const code = searchCode.trim().toUpperCase()
    if (!isValid(code)) return

    setIsPrinting(true)
    setShowTicket(false)
    setIsZoomed(false)

    mutation.mutate(code, {
      onSuccess: (result) => {
        setData(result)
        setError(null)
        openTicket()
      },
      onError: (err) => {
        setData(undefined)
        setError(err ?? new Error('search failed'))
        if (renderError) openTicket()
        else setIsPrinting(false)
      },
    })
  }

  useEffect(() => {
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleReset()
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [])

  return (
    <>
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
                <span className="tracking-[0.5em] uppercase font-semibold text-[9px] text-primary/60">
                  MAQUININHA BRINDE GAV
                </span>
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 bg-primary rounded-full animate-ping" />
                  <span className="tracking-[0.15em] uppercase font-semibold text-[12px] text-primary drop-shadow-[0_0_8px_rgba(var(--primary-rgb),0.8)]">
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
                maxLength={maxLength}
                disabled={isPrinting || isZoomed}
                value={searchCode}
                onChange={(e) => setSearchCode(e.target.value.toUpperCase())}
                placeholder={placeholder}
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
              disabled={isPrinting || !isValid(searchCode.trim()) || isZoomed}
              className="bg-primary hover:bg-primary-hover disabled:bg-slate-700 text-white px-10 py-4 rounded-xl font-bold transition-all shadow-lg active:scale-95 cursor-pointer"
            >
              {submitLabel}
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

              {error ? renderError?.(error) : data !== undefined && renderResult(data, handleReset)}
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
    </>
  )
}
