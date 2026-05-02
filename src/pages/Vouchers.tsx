import { useState, useEffect } from 'react';
import { 
  Search, XCircle, ShieldCheck, Scissors, Loader2, X 
} from 'lucide-react';
import { MOCK_VOUCHERS, type Voucher } from '../mocks/vouchersMock';

export function Vouchers() {
  const [searchCode, setSearchCode] = useState('');
  const [validationResult, setValidationResult] = useState<Voucher | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [showTicket, setShowTicket] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const [error, setError] = useState(false);

  const isAndroid = typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().indexOf("android") > -1;

  const handleReset = () => {
    setIsZoomed(false);
    setShowTicket(false);
    setSearchCode('');
    setValidationResult(null);
  };

  const handleValidate = (e: React.FormEvent) => {
    e.preventDefault();
    setIsPrinting(true);
    setShowTicket(false);
    setIsZoomed(false);

    // Timeout do "imprimindo" no LCD (3 segundos)
    setTimeout(() => {
      const found = MOCK_VOUCHERS.find(v => v.code === searchCode);
      if (found) {
        setValidationResult(found);
        setError(false);
      } else {
        setValidationResult(null);
        setError(true);
      }
      
      setIsPrinting(false);
      setShowTicket(true); 

      // ZOOM dispara exatamente em 1.5s (sincronizado com a animação CSS)
      setTimeout(() => {
        setIsZoomed(true);
      }, 1500); 
    }, 2000);
  };

  useEffect(() => {
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleReset();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in duration-500 pb-20 relative">
      
      <header className={`${isZoomed ? 'opacity-10' : 'opacity-100'} transition-opacity duration-500 text-left px-4 md:px-0`}>
        <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">Vouchers</h1>
        <p className="text-text-muted font-medium mt-1 text-left">Valide os benefícios da GAV Resorts.</p>
      </header>

      {isZoomed && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[60]" onClick={handleReset} />
      )}

      <div className="relative max-w-2xl mx-auto w-full md:px-0">
        <div className={`relative bg-slate-800 border-b-[12px] border-slate-900 rounded-t-[40px] p-6 md:p-12 flex flex-col items-center text-center w-full shadow-2xl z-[50] transition-all duration-500 ${isZoomed ? 'opacity-20 scale-90' : 'opacity-100'}`}>
          
          <div className="w-full bg-slate-950 rounded-lg p-4 mb-8 border-2 border-slate-700 font-mono text-primary text-sm flex items-center justify-center min-h-[100px] shadow-[inset_0_2px_10px_rgba(0,0,0,1)]">
            {isPrinting ? (
              <div className="flex flex-col items-center gap-2 text-primary font-bold">
                <Loader2 className="animate-spin" size={24} />
                <span className="animate-pulse tracking-widest uppercase text-[10px]">Imprimindo...</span>
              </div>
            ) : (
              <span className="tracking-[0.2em] opacity-70 uppercase font-bold text-[10px] text-primary">Aguardando Voucher GAV</span>
            )}
          </div>
          
          <form onSubmit={handleValidate} className="w-full flex flex-col sm:flex-row gap-3 relative z-10 text-left">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
              <input 
                type="text" 
                inputMode="numeric"
                disabled={isPrinting || isZoomed}
                value={searchCode}
                onChange={(e) => setSearchCode(e.target.value.replace(/\D/g, ''))}
                placeholder="CÓDIGO BRINDE" 
                className="w-full bg-slate-900 border border-slate-700 rounded-xl py-4 pl-12 pr-12 outline-none focus:border-primary transition-all font-mono font-bold tracking-[0.3em] text-sm text-white"
              />
              {searchCode && !isPrinting && (
                <button type="button" onClick={() => setSearchCode('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white transition-colors">
                  <X size={18} />
                </button>
              )}
            </div>
            <button 
              type="submit" 
              disabled={isPrinting || !searchCode || isZoomed}
              className="bg-primary hover:bg-primary-hover disabled:bg-slate-700 text-white px-10 py-4 rounded-xl font-bold transition-all shadow-lg active:scale-95"
            >
              ESCANEAR
            </button>
          </form>

          <div className="absolute -bottom-2 w-[92%] h-4 bg-slate-950 rounded-b-xl shadow-[inset_0_4px_10px_rgba(0,0,0,0.8)] border-t-2 border-slate-700 z-[55]" />
        </div>

        <div className={`
          ${isZoomed 
            ? 'fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 scale-100 sm:scale-125 z-[70] p-2' 
            : `absolute left-1/2 -translate-x-1/2 top-[calc(100%-8px)] z-[40] p-0`}
          /* LARGURA FIXA: 340px (Desktop/iOS) ou 310px (Android) */
          ${isAndroid && !isZoomed ? 'w-[310px]' : 'w-[340px]'}
          transition-all duration-1000 ease-in-out bg-transparent
          ${!showTicket ? 'hidden' : 'block'}
        `}>
          <div className={`relative overflow-hidden bg-transparent rounded-b-sm transition-all duration-500 ${isZoomed ? 'max-h-[90vh] overflow-y-auto scrollbar-hide' : 'max-h-none'}`}> 
            <div className="animate-thermal-print shadow-2xl bg-[#fffef0] border-x border-b border-slate-300 p-6 flex flex-col gap-5 relative">
              
              {isZoomed && (
                <button onClick={handleReset} className="absolute top-2 right-2 p-2 bg-slate-200 rounded-full text-slate-800 md:hidden z-[80]">
                  <X size={20} />
                </button>
              )}

              <div className="absolute -top-2 left-0 right-0 h-4 bg-[#fffef0] [mask-image:url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMTAiIHZpZXdCb3g9IjAgMCAyMCAxMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMCAxMEwxMCAwTDIwIDEwSDBaIiBmaWxsPSJibGFjayIvPjwvc3ZnPg==')] bg-repeat-x" />

              {error ? (
                <div className="py-8 text-center flex flex-col items-center gap-4 font-bold">
                  <XCircle size={56} className="text-red-600" />
                  <h3 className="font-black text-2xl text-slate-900 uppercase tracking-tighter leading-none">Inexistente</h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase border-t border-dashed border-slate-300 pt-4 text-center leading-relaxed">
                    Código não encontrado no sistema GAV.
                  </p>
                </div>
              ) : validationResult && (
                <div className="flex flex-col gap-5 font-bold text-left">
                  <div className="text-center border-b border-dashed border-slate-300 pb-4">
                    <p className="text-[10px] font-black text-slate-400 tracking-[0.3em] uppercase">GAV Resorts • Recibo</p>
                    <h3 className={`text-2xl font-black mt-2 uppercase ${validationResult.status === 'valid' ? 'text-green-600' : 'text-amber-600'}`}>
                      {validationResult.status === 'valid' ? 'Disponível' : validationResult.status === 'used' ? 'Já Usado' : 'Expirado'}
                    </h3>
                  </div>

                  <div className="bg-white border-2 border-dashed border-slate-200 p-4 rounded-lg text-center relative">
                    <Scissors size={14} className="absolute -top-2 left-1/2 -translate-x-1/2 text-slate-300 rotate-90" />
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none">Brinde Autorizado</p>
                    <p className="text-2xl font-black text-slate-900 mt-2 leading-tight">{validationResult.benefit}</p>
                  </div>

                  <div className="space-y-4 text-left font-bold">
                    <div>
                      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none">Portador Original</p>
                      <p className="text-sm font-bold text-slate-900 uppercase mt-1">{validationResult.customerName}</p>
                    </div>

                    {validationResult.status === 'used' && validationResult.usedBy && (
                      <div className="flex items-center gap-2">
                        <ShieldCheck size={14} className="text-amber-600" />
                        <div>
                          <p className="text-[9px] font-black uppercase text-amber-600/60 leading-none tracking-widest">Utilizado por</p>
                          <p className="text-xs font-black text-amber-600 mt-1 uppercase">{validationResult.usedBy}</p>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-4 font-bold">
                      <div>
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Gerente</p>
                        <p className="text-[11px] font-bold text-slate-800 uppercase mt-1">{validationResult.managerName}</p>
                      </div>
                      <div>
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Sala</p>
                        <p className="text-[11px] font-bold text-slate-800 uppercase mt-1">{validationResult.issuingRoom}</p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-dashed border-slate-300 text-left font-bold">
                      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest text-left">Localização</p>
                      <p className="text-xs font-bold text-slate-800 uppercase mt-1">{validationResult.location}</p>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-dashed border-slate-300 text-center font-bold">
                    <div className="flex justify-between text-[9px] font-bold text-slate-400 uppercase mb-4 px-1">
                      <span>Emi: {validationResult.issueDateTime.split(' ')[0]}</span>
                      <span className="text-red-500">Exp: {validationResult.expirationDate.split(' ')[0]}</span>
                    </div>
                    <div className="h-10 w-full bg-[repeating-linear-gradient(90deg,#000,#000_1px,transparent_1px,transparent_4px)] opacity-10 mb-2" />
                    <p className="font-mono text-[10px] font-bold tracking-[0.4em] text-slate-600 uppercase">{validationResult.code}</p>
                  </div>
                  
                  <button 
                    onClick={handleReset} 
                    className="w-full bg-slate-900 text-white py-4 rounded-xl text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all"
                  >
                    RASGAR E FECHAR
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes thermal-print {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(0); }
        }
        .animate-thermal-print {
          animation: thermal-print 1.5s cubic-bezier(0.2, 0, 0.4, 1) forwards;
        }
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
      `}</style>
    </div>
  );
}