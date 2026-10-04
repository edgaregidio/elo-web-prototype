import { useCallback } from 'react'
import { useBeforeUnload } from 'react-router-dom'

/**
 * Enquanto `active`, fechar ou recarregar a aba pede confirmação (ex.: senha
 * mostrada uma vez, ainda não copiada ou salva). Navegação interna não é
 * bloqueada: com <BrowserRouter> não há `useBlocker` (dívida: data router).
 */
export function useLeaveGuard(active: boolean): void {
  useBeforeUnload(
    useCallback(
      (event: BeforeUnloadEvent) => {
        if (!active) return
        event.preventDefault()
        // Navegadores antigos só pedem confirmação com `returnValue` preenchido.
        event.returnValue = ''
      },
      [active],
    ),
  )
}
