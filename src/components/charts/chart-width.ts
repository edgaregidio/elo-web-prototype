import { useEffect, useState } from 'react'
import { CHART_WIDTH } from './chart-types'

const MIN_WIDTH = 240

/**
 * Largura real do card. O `viewBox` passa a ter essa largura (1 unidade = 1 px),
 * então fonte, marcadores e margens não encolhem em tela estreita. Sem
 * `ResizeObserver` (ou sem layout, como no jsdom) fica a largura de referência.
 * `ref` é callback de propósito: o gráfico vazio nem renderiza o elemento, e o
 * observador precisa pegá-lo quando ele aparecer.
 */
export function useChartWidth() {
  const [element, setElement] = useState<HTMLElement | null>(null)
  const [width, setWidth] = useState(CHART_WIDTH)
  useEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const measured = Math.round(element.getBoundingClientRect().width)
      if (measured > 0) setWidth(Math.max(MIN_WIDTH, measured))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return { ref: setElement, width }
}
