import { AlertCircle } from 'lucide-react'
import { useEscapeKey } from '../../hooks/use-escape-key'

/**
 * O modal "Deseja realmente sair?" (extraído de `SidebarLeft.tsx`, PP-258) —
 * compartilhado por quem dispara o logout (hoje o rodapé do menu lateral e o
 * dropdown do avatar no `Navbar`). Cada chamador guarda o próprio `open`
 * (`useLogoutConfirm`): não há estado compartilhado entre os dois gatilhos.
 */
export function LogoutConfirmModal({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void
  onCancel: () => void
}) {
  useEscapeKey(onCancel, true)

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCancel} />

      <div className="relative bg-page w-full max-w-sm rounded-3xl p-8 shadow-2xl border border-border animate-in zoom-in duration-200">
        <div className="flex flex-col items-center text-center gap-6">
          <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center">
            <AlertCircle size={32} />
          </div>

          <div>
            <h3 className="text-xl font-bold text-text-base">Deseja realmente sair?</h3>
            <p className="text-text-muted mt-2">
              Você precisará fazer login novamente para acessar o portal.
            </p>
          </div>

          <div className="flex flex-col w-full gap-3">
            <button
              onClick={onConfirm}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-4 rounded-2xl transition-colors cursor-pointer"
            >
              Sim, encerrar sessão
            </button>
            <button
              onClick={onCancel}
              className="w-full bg-card hover:bg-border text-text-base font-bold py-4 rounded-2xl transition-colors border border-border cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
