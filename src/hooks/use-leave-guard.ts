import { useCallback, useRef } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router-dom'

/**
 * Mesmo texto do `window.confirm` dos dois chamadores (PP-46 e PP-204): os
 * dois perdem a mesma coisa (uma senha ainda não copiada/salva) ao navegar.
 * Exportada porque um chamador que personaliza `message` só para ALGUNS
 * casos (ex.: `UserPage`, revisão final do PP-287) ainda precisa deste texto
 * exato para os outros — sem reescrevê-lo num segundo lugar.
 */
export const LEAVE_CONFIRM_MESSAGE =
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
 *
 * `shouldBlockTo` (opcional, Tarefa 5): nem toda navegação enquanto `active`
 * é "sair da tela" — `UserPage` tem abas (`/senha` e as que virão), e trocar
 * de aba não perde nada (o estado mora na casca, não na aba). Sem isto, só
 * abrir a aba "Senha" com uma senha gerada já dispararia o `confirm` feito
 * pra proteger contra Voltar/menu/outro link. Recebe o pathname de destino e
 * devolve se ESSA navegação específica deve mesmo ser bloqueada; omitido,
 * bloqueia sempre que `active` (o comportamento de antes, usado também pelo
 * `UserPasswordActions`, que não tem abas).
 *
 * `message` (opcional, revisão final do PP-287): o texto do `confirm`.
 * Default `LEAVE_CONFIRM_MESSAGE` (senha não copiada) — mantém todo chamador
 * existente (`UserPasswordActions`, e o próprio `UserPage` para o motivo
 * senha) idêntico sem precisar passar nada. `UserPage` tem uma SEGUNDA razão
 * de bloquear (Dados/Permissões não salvos ao trocar de aba, Tarefa 9) cujo
 * texto não tem nada a ver com senha — por isso aceita também uma função do
 * pathname de destino, para devolver o texto certo por ramo (mesma decisão
 * que `shouldBlockTo` já faz) em vez de uma string fixa.
 */
export function useLeaveGuard(
  active: boolean,
  shouldBlockTo?: (nextPathname: string) => boolean,
  message: string | ((nextPathname: string) => string) = LEAVE_CONFIRM_MESSAGE,
): () => void {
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
    useCallback(
      ({ nextLocation }) => {
        if (bypassNext.current) {
          bypassNext.current = false
          return false
        }
        if (!active) return false
        if (shouldBlockTo && !shouldBlockTo(nextLocation.pathname)) return false
        const confirmMessage =
          typeof message === 'function' ? message(nextLocation.pathname) : message
        return !window.confirm(confirmMessage)
      },
      [active, shouldBlockTo, message],
    ),
  )

  return useCallback(() => {
    bypassNext.current = true
  }, [])
}
