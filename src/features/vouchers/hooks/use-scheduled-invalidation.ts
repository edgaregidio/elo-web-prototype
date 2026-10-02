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
 * de novo cancela o que falta.
 *
 * O `onSuccess` da mutation roda mesmo com o modal fechado e a página já
 * desmontada (é da mutation, não do componente). Por isso agendar é recusado
 * quando o componente já desmontou ou quando o escopo do envio (`forScope`)
 * não é mais o atual: o 202 de A que chega com a página em B não agenda nada
 * para A. Assim nenhum timer escapa do hook.
 */
export function useScheduledInvalidation(scope: unknown) {
  const queryClient = useQueryClient()
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const mounted = useRef(false)
  const currentScope = useRef(scope)

  const clear = useCallback(() => {
    for (const t of timers.current) clearTimeout(t)
    timers.current = []
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clear()
    }
  }, [clear])

  useEffect(() => {
    currentScope.current = scope
    return clear
  }, [clear, scope])

  return useCallback(
    (queryKey: QueryKey, delaysMs: readonly number[], forScope: unknown = currentScope.current) => {
      if (!mounted.current || !Object.is(forScope, currentScope.current)) return
      clear()
      timers.current = delaysMs.map((ms) =>
        setTimeout(() => void queryClient.invalidateQueries({ queryKey }), ms),
      )
    },
    [clear, queryClient],
  )
}
