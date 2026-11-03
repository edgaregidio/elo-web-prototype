import { toast } from 'sonner'
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react'

/**
 * notify - Sistema de notificações personalizado.
 * Ajustado para aceitar mensagem e descrição opcional.
 */
export const notify = {
  success: (message: string, description?: string) => {
    toast.custom((t) => (
      <div className="group relative flex w-[380px] items-center gap-4 overflow-hidden rounded-[24px] border border-white/10 bg-white/60 p-4 shadow-2xl backdrop-blur-2xl transition-all animate-in fade-in slide-in-from-top-2 dark:border-white/5 dark:bg-[#1A1A1A]/70">
        <div className="bg-green-500/10 p-2.5 rounded-xl shrink-0 text-green-500">
          <CheckCircle2 size={20} />
        </div>
        <div className="flex-1">
          <p className="text-green-500 text-base font-bold leading-tight mt-0.5">{message}</p>
          {description && (
            <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-0.5 font-medium">
              {description}
            </p>
          )}
        </div>
        <button
          onClick={() => toast.dismiss(t)}
          className="text-gray-400 hover:text-gray-900 dark:hover:text-white p-1 transition-colors"
        >
          <X size={16} />
        </button>
      </div>
    ))
  },

  error: (message: string, description?: string) => {
    toast.custom((t) => (
      <div className="group relative flex w-[380px] items-center gap-4 overflow-hidden rounded-[24px] border border-white/10 bg-white/60 p-4 shadow-2xl backdrop-blur-2xl transition-all animate-in fade-in slide-in-from-top-2 dark:border-white/5 dark:bg-[#1A1A1A]/70">
        <div className="bg-red-500/10 p-2.5 rounded-xl shrink-0 text-red-500">
          <AlertCircle size={20} />
        </div>
        <div className="flex-1">
          <p className="text-red-500 text-base font-bold leading-tight mt-0.5">{message}</p>
          {description && (
            <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-0.5 font-medium">
              {description}
            </p>
          )}
        </div>
        <button
          onClick={() => toast.dismiss(t)}
          className="text-gray-400 hover:text-gray-900 dark:hover:text-white p-1 transition-colors"
        >
          <X size={16} />
        </button>
      </div>
    ))
  },

  warning: (message: string, description?: string) => {
    toast.custom((t) => (
      <div className="group relative flex w-[380px] items-center gap-4 overflow-hidden rounded-[24px] border border-white/10 bg-white/60 p-4 shadow-2xl backdrop-blur-2xl transition-all animate-in fade-in slide-in-from-top-2 dark:border-white/5 dark:bg-[#1A1A1A]/70">
        <div className="bg-amber-500/10 p-2.5 rounded-xl shrink-0 text-amber-500">
          <AlertTriangle size={20} />
        </div>
        <div className="flex-1">
          <p className="text-amber-500 text-base font-bold leading-tight mt-0.5">{message}</p>
          {description && (
            <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-0.5 font-medium">
              {description}
            </p>
          )}
        </div>
        <button
          onClick={() => toast.dismiss(t)}
          className="text-gray-400 hover:text-gray-900 dark:hover:text-white p-1 transition-colors"
        >
          <X size={16} />
        </button>
      </div>
    ))
  },

  info: (message: string, description?: string) => {
    toast.custom((t) => (
      <div className="group relative flex w-[380px] items-center gap-4 overflow-hidden rounded-[24px] border border-white/10 bg-white/60 p-4 shadow-2xl backdrop-blur-2xl transition-all animate-in fade-in slide-in-from-top-2 dark:border-white/5 dark:bg-[#1A1A1A]/70">
        <div className="bg-blue-500/10 p-2.5 rounded-xl shrink-0 text-blue-500">
          <Info size={20} />
        </div>
        <div className="flex-1">
          <p className="text-blue-500 text-base font-bold leading-tight mt-0.5">{message}</p>
          {description && (
            <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-0.5 font-medium">
              {description}
            </p>
          )}
        </div>
        <button
          onClick={() => toast.dismiss(t)}
          className="text-gray-400 hover:text-gray-900 dark:hover:text-white p-1 transition-colors"
        >
          <X size={16} />
        </button>
      </div>
    ))
  },

  /**
   * Aviso persistente com uma ação (PP-685, "Nova versão disponível"): não
   * some sozinho e o `id` fixo impede empilhar o mesmo aviso duas vezes.
   */
  actionable: (
    id: string,
    message: string,
    action: { label: string; onClick: () => void },
    description?: string,
  ) => {
    toast.custom(
      (t) => (
        <div className="group relative flex w-[380px] items-center gap-4 overflow-hidden rounded-[24px] border border-white/10 bg-white/60 p-4 shadow-2xl backdrop-blur-2xl transition-all animate-in fade-in slide-in-from-top-2 dark:border-white/5 dark:bg-[#1A1A1A]/70">
          <div className="bg-blue-500/10 p-2.5 rounded-xl shrink-0 text-blue-500">
            <Info size={20} />
          </div>
          <div className="flex-1">
            <p className="text-blue-500 text-base font-bold leading-tight mt-0.5">{message}</p>
            {description && (
              <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-0.5 font-medium">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={action.onClick}
            className="shrink-0 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-white hover:bg-primary-hover cursor-pointer"
          >
            {action.label}
          </button>
          <button
            type="button"
            aria-label="Fechar aviso"
            onClick={() => toast.dismiss(t)}
            className="text-gray-400 hover:text-gray-900 dark:hover:text-white p-1 transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      ),
      { id, duration: Infinity },
    )
  },
}
