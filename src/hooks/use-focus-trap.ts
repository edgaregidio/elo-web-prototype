import { useEffect, useRef } from 'react'

/**
 * Prende o foco dentro do diálogo enquanto ele estiver aberto, e devolve o
 * foco a quem o abriu ao fechar.
 *
 * `aria-modal="true"` é uma PROMESSA ao leitor de tela — "o resto da página
 * está inerte" — e o atributo sozinho não a cumpre: sem isto, Tab sai do
 * diálogo e passeia pela tabela atrás dele, onde há caixas de seleção que
 * mudam justamente o lote prestes a ser confirmado. Numa caixa que libera
 * pagamento, isso não é detalhe de acessibilidade.
 *
 * A lista de focáveis é recalculada a cada Tab em vez de memorizada: o botão
 * de confirmar nasce desabilitado e só habilita depois da conferência e da
 * senha, então uma lista tirada na montagem nunca o incluiria.
 */
export function useFocusTrap(active: boolean) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!active) return
    const node = ref.current
    if (!node) return

    const previous = document.activeElement as HTMLElement | null
    const focusables = () =>
      Array.from(
        node.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => !el.hasAttribute('disabled'))

    focusables()[0]?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) return
      const first = list[0]
      const last = list[list.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    node.addEventListener('keydown', onKeyDown)
    return () => {
      node.removeEventListener('keydown', onKeyDown)
      // Devolver o foco é a outra metade: sem isto ele volta para o `<body>` e
      // quem navega por teclado recomeça do topo da página a cada lote.
      previous?.focus?.()
    }
  }, [active])

  return ref
}
