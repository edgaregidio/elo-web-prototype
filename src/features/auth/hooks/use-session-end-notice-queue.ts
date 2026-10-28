import { useCallback, useEffect, useState } from 'react'
import {
  MAX_SESSION_END_NOTICES,
  SESSION_END_NOTICES_EVENT,
  takeSessionEndNotices,
  type SessionEndNotice,
} from '../storage/token-store'

/**
 * Os avisos da fila desta aba, tirados dela ao serem mostrados: o `/login`
 * monta e os retira (um reload depois disso não os traz de volta), e um aviso
 * enfileirado com a tela aberta (a sessão que acabou na espera do login)
 * aparece na hora. Os retirados ficam aqui até serem fechados.
 */
export function useSessionEndNoticeQueue() {
  const [notices, setNotices] = useState<SessionEndNotice[]>([])
  useEffect(() => {
    const take = () => {
      const taken = takeSessionEndNotices()
      if (taken.length === 0) return
      // O mesmo limite da fila: na tela também cabem só os mais novos.
      setNotices((shown) =>
        [
          ...shown,
          ...taken.filter(
            (n) => !shown.some((s) => s.title === n.title && s.message === n.message),
          ),
        ].slice(-MAX_SESSION_END_NOTICES),
      )
    }
    // Sincroniza com um sistema externo (sessionStorage).
    take()
    window.addEventListener(SESSION_END_NOTICES_EVENT, take)
    return () => window.removeEventListener(SESSION_END_NOTICES_EVENT, take)
  }, [])
  const dismiss = useCallback(
    (message: string) => setNotices((shown) => shown.filter((n) => n.message !== message)),
    [],
  )
  const clear = useCallback(() => setNotices([]), [])
  return { notices, dismiss, clear }
}
