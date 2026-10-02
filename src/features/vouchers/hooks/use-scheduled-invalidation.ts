import { useCallback, useEffect, useRef } from 'react'
import { useQueryClient, type QueryKey } from '@tanstack/react-query'

/**
 * Invalidações atrasadas de uma query, presas ao componente e a um escopo.
 *
 * Existe para o reenvio de e-mail: a rota responde 202 e o worker grava o
 * `NotificationLog` DEPOIS, então a recarga imediata de "Envios" quase sempre
 * volta sem a linha nova. Duas recargas atrasadas (e só duas) cobrem o caso
 * comum sem poll contínuo. Escolhido em vez de `refetchInterval` porque não
 * precisa decidir quando "a linha nova chegou" (o envio pode até não gerar
 * linha visível para o perfil) e termina sozinho.
 *
 * Os timers vivem aqui, no componente que mostra a seção — não no modal, que
 * desmonta ao enviar. Desmontar, trocar o `scope` (outro voucher) ou agendar
 * de novo cancela o que falta: nada vaza.
 */
export function useScheduledInvalidation(scope: unknown) {
  const queryClient = useQueryClient()
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const clear = useCallback(() => {
    for (const t of timers.current) clearTimeout(t)
    timers.current = []
  }, [])

  useEffect(() => clear, [clear, scope])

  return useCallback(
    (queryKey: QueryKey, delaysMs: readonly number[]) => {
      clear()
      timers.current = delaysMs.map((ms) =>
        setTimeout(() => void queryClient.invalidateQueries({ queryKey }), ms),
      )
    },
    [clear, queryClient],
  )
}
