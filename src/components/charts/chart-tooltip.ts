import type { PointerEvent } from 'react'

/** Uma linha do tooltip; `color` é o marcador da série (o texto sempre diz quem é). */
export interface TooltipRow {
  label: string
  value: string
  color?: string
}

/** O que mostrar e onde: `x`/`y` em unidades do `viewBox` (o frame converte em %). */
export interface TooltipTarget {
  x: number
  y: number
  title: string
  rows: TooltipRow[]
}

/** Handlers de ponteiro que o `ChartFrame` entrega a cada marca (barra, ponto, fatia). */
export type BindTooltip = (target: TooltipTarget) => {
  onPointerEnter: () => void
  onPointerDown: (event: PointerEvent) => void
  onPointerLeave: (event: PointerEvent) => void
}

/**
 * Mouse mostra ao entrar e some ao sair; toque mostra ao tocar e some ao tocar fora
 * (o `pointerleave` do toque dispara ao soltar o dedo — esconder ali apagaria o
 * tooltip no mesmo instante).
 */
export function makeBindTooltip(
  show: (target: TooltipTarget) => void,
  hide: () => void,
): BindTooltip {
  return (target) => ({
    onPointerEnter: () => show(target),
    onPointerDown: (event) => {
      event.stopPropagation()
      show(target)
    },
    onPointerLeave: (event) => {
      if (event.pointerType === 'mouse') hide()
    },
  })
}
