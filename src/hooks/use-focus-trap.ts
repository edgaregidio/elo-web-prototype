import { useEffect, useRef } from 'react'

/**
 * Prende o foco dentro do diálogo enquanto ele estiver aberto, e devolve o
 * foco a quem o abriu ao fechar.
 *
 * `aria-modal="true"` é uma PROMESSA ao leitor de tela — "o resto da página
 * está inerte" — e o atributo sozinho não a cumpre: sem isto, Tab sai do
 * diálogo e passeia pela tela atrás dele. Extraído de `BatchConfirmDialog`
 * (onde nasceu, para o modal de aprovação de extratos) porque
 * `StatementInvoicePanel` precisa da mesma garantia para os modais de
 * enviar/excluir/substituir NF.
 *
 * A lista de focáveis é recalculada a cada Tab em vez de memorizada: um botão
 * de confirmar que nasce desabilitado e só habilita depois de uma condição
 * (checklist, arquivo selecionado) não entraria numa lista tirada na
 * montagem.
 *
 * `key` é para quando `active` continua `true` mas o CONTEÚDO do diálogo
 * troca de um nó para outro — ex.: `StatementInvoicePanel` saindo do modo
 * `replace` para `send`, onde um `<div>` desmonta e outro monta com o mesmo
 * `ref`. Sem uma chave que mude, o efeito (preso a `[active]`) não reroda, o
 * listener de `keydown` fica pendurado no nó já desmontado e o Tab escapa
 * para a tela de trás.
 */
export function useFocusTrap(active: boolean, key?: string | number) {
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
  }, [active, key])

  return ref
}
