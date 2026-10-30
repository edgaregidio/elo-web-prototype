import { useEffect, useRef } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { env } from '../../config/env'
import { notify } from '../components/@core/CustomToast'

export const UPDATE_TOAST_ID = 'pwa-update-available'

/**
 * Registra o service worker (PP-685) e avisa quando há versão nova. O SW novo
 * fica em espera até o operador clicar em "Recarregar": a página NUNCA recarrega
 * sozinha, para não perder uma baixa em andamento.
 *
 * O registro só acontece com `VITE_PARTNER_WEB` ligada: a flag é embutida no
 * bundle, então com ela desligada (prod até o OK da GAV) o painel da GAV segue
 * sem service worker nenhum.
 */
export function useServiceWorkerUpdate(enabled: boolean = env.partnerWeb): void {
  // O StrictMode roda o efeito duas vezes em dev; o registro é uma vez só.
  const registered = useRef(false)

  useEffect(() => {
    if (!enabled || registered.current) return
    registered.current = true

    const updateSW = registerSW({
      onNeedRefresh() {
        notify.actionable(
          UPDATE_TOAST_ID,
          'Nova versão disponível',
          { label: 'Recarregar', onClick: () => void updateSW(true) },
          'Recarregue quando terminar a baixa em andamento.',
        )
      },
    })
  }, [enabled])
}
