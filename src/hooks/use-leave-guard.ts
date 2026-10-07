import { useCallback, useRef } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router-dom'

/**
 * Mesmo texto do `window.confirm` dos dois chamadores (PP-46 e PP-204): os
 * dois perdem a mesma coisa (uma senha ainda não copiada/salva) ao navegar.
 */
const LEAVE_CONFIRM_MESSAGE =
  'Esta senha ainda não foi copiada ou salva. Se você sair desta tela agora, ela será perdida. Continuar?'

/**
 * Enquanto `active`: fechar ou recarregar a aba pede confirmação do
 * navegador (`beforeunload`); Voltar ou navegar pelo menu pede a MESMA coisa,
 * via `window.confirm` dentro do `useBlocker` (PP-244) — `shouldBlock` pode
 * ser uma função síncrona que decide ali mesmo, sem precisar de uma tela de
 * confirmação própria. Exige um data router acima (`createBrowserRouter` +
 * `RouterProvider`, `main.tsx`); `renderWithProviders` já dá isso a todo
 * teste de página.
 *
 * Devolve `allowNextNavigation`: o próprio código que mostra a senha também
 * navega sozinho ao terminar (ex.: para a lista, depois de salvar) — nesse
 * instante `active` ainda está `true` (o campo/estado só muda de verdade no
 * próximo render), e sem isto o `navigate()` do PRÓPRIO fluxo de sucesso
 * seria pego pelo mesmo `confirm` que existe para o operador, não para o
 * código. Chame antes de QUALQUER `navigate()` que o componente dispare por
 * conta própria enquanto `active` pode ainda valer — a trava do `confirm`
 * continua valendo pra tudo que vier de fora (Voltar, menu, link).
 */
export function useLeaveGuard(active: boolean): () => void {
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

  const bypassNext = useRef(false)
  useBlocker(
    useCallback(() => {
      if (bypassNext.current) {
        bypassNext.current = false
        return false
      }
      return active && !window.confirm(LEAVE_CONFIRM_MESSAGE)
    }, [active]),
  )

  return useCallback(() => {
    bypassNext.current = true
  }, [])
}
