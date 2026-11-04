import { useEffect, useRef } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { env } from '../../config/env'
import { notify } from '../components/@core/CustomToast'

export const UPDATE_TOAST_ID = 'pwa-update-available'

/**
 * O navegador só busca o `sw.js` ao navegar/recarregar (e no máximo a cada ~24 h).
 * Um app instalado que fica aberto o turno inteiro precisa perguntar por conta
 * própria: a cada 5 min e sempre que volta a ficar visível.
 */
export const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000

/**
 * Kill switch da flag: o navegador mantém o service worker instalado (e serve o
 * app dele) mesmo depois que um deploy novo deixa de registrá-lo. Com a flag
 * desligada, desregistra tudo e apaga os caches, para o próximo carregamento
 * vir direto da rede. Nunca lança: sem suporte ou com falha, segue como estava.
 */
export async function removeServiceWorkers(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registrations.map((r) => r.unregister()))
    }
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
    }
  } catch {
    // Melhor esforço: não há o que mostrar ao operador.
  }
}

/**
 * Registra o service worker (PP-685) e avisa quando há versão nova. O SW novo
 * fica em espera até o operador clicar em "Recarregar": a página NUNCA recarrega
 * sozinha, para não perder uma baixa em andamento.
 *
 * O registro só acontece com `VITE_PARTNER_WEB` ligada: a flag é embutida no
 * bundle, então com ela desligada (prod até o OK da GAV) o painel da GAV segue
 * sem service worker nenhum. Desligada, o hook também desfaz um service worker
 * que um deploy anterior (flag ligada) tenha deixado instalado — ver
 * `removeServiceWorkers`.
 */
export function useServiceWorkerUpdate(enabled: boolean = env.partnerWeb): void {
  // O StrictMode roda o efeito duas vezes em dev; o registro é uma vez só.
  const registered = useRef(false)

  useEffect(() => {
    if (registered.current) return
    registered.current = true
    if (!enabled) {
      void removeServiceWorkers()
      return
    }

    const updateSW = registerSW({
      onRegisteredSW(_url, registration) {
        if (!registration) return
        // Vale o app todo, uma vez: não há o que desfazer ao desmontar.
        const check = () => void registration.update().catch(() => {})
        setInterval(check, UPDATE_CHECK_INTERVAL_MS)
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check()
        })
      },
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
