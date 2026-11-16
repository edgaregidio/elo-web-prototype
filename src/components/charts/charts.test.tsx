import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BarSeries } from './BarSeries'
import { ChartError, ChartLoading } from './ChartStates'
import { Donut } from './Donut'
import { LineSeries } from './LineSeries'
import { StackedBar } from './StackedBar'
import {
  axisBottomProps,
  axisLeftProps,
  fitLabel,
  numericTicks,
  valueAxisWidth,
  visibleTicks,
} from './axis-style'
import { summarizeBars, summarizeSeries } from './chart-summary'

const series = [
  { key: 'issued', label: 'Emitidos' },
  { key: 'consumed', label: 'Consumidos' },
]
const points = [
  { label: 'jul/2026', values: { issued: 10, consumed: 4 } },
  { label: 'ago/2026', values: { issued: 30, consumed: 12 } },
  { label: 'set/2026', values: { issued: 20, consumed: 15 } },
]

describe('chart-summary', () => {
  it('série: intervalo, total e pico de cada série', () => {
    expect(summarizeSeries('Vouchers por mês', points, series)).toBe(
      'Vouchers por mês, de jul/2026 a set/2026. Emitidos: total 60, maior 30 em ago/2026; Consumidos: total 31, maior 15 em set/2026.',
    )
  })

  it('barras: maior e menor, com o formatador', () => {
    expect(
      summarizeBars(
        'Repasse',
        [
          { label: 'A', value: 100 },
          { label: 'B', value: 300 },
        ],
        (v) => `R$ ${v}`,
      ),
    ).toBe('Repasse: 2 itens. Maior: B, R$ 300. Menor: A, R$ 100.')
  })

  it('vazio diz que não há dados', () => {
    expect(summarizeBars('Repasse', [])).toBe('Repasse: sem dados no período.')
  })
})

describe('LineSeries', () => {
  it('role=img com o resumo gerado, um ponto por dado e legenda', () => {
    const { container } = render(
      <LineSeries title="Vouchers por mês" points={points} series={series} />,
    )
    const img = screen.getByRole('img')
    expect(img).toHaveAttribute('aria-label', summarizeSeries('Vouchers por mês', points, series))
    expect(container.querySelectorAll('circle[data-point]')).toHaveLength(6)
    expect(screen.getByText('Emitidos')).toBeInTheDocument()
  })

  it('sem pontos: nenhum SVG, só "Sem dados no período"', () => {
    const { container } = render(<LineSeries title="X" points={[]} series={series} />)
    expect(container.querySelector('svg')).toBeNull()
    expect(screen.getByText('Sem dados no período')).toBeInTheDocument()
  })
})

describe('BarSeries', () => {
  const bars = [
    { label: 'Parceiro A', value: 5 },
    { label: 'Parceiro B', value: 9 },
  ]
  it.each(['vertical', 'horizontal'] as const)(
    '%s: um rect por barra e aria-label',
    (orientation) => {
      const { container } = render(
        <BarSeries title="Ranking" bars={bars} orientation={orientation} />,
      )
      expect(container.querySelectorAll('rect[data-bar]')).toHaveLength(2)
      expect(screen.getByRole('img')).toHaveAttribute('aria-label', summarizeBars('Ranking', bars))
    },
  )

  it('sem barras: vazio', () => {
    const { container } = render(<BarSeries title="Ranking" bars={[]} />)
    expect(container.querySelector('svg')).toBeNull()
    expect(screen.getByText('Sem dados no período')).toBeInTheDocument()
  })
})

describe('StackedBar', () => {
  it('um segmento por valor não nulo, resumo por série', () => {
    const stackSeries = [
      { key: 'a', label: '0-30 dias' },
      { key: 'b', label: '31-60 dias' },
      { key: 'c', label: '60+ dias' },
    ]
    const stacks = [{ label: 'Extratos', values: { a: 3, b: 0, c: 2 } }]
    const { container } = render(
      <StackedBar title="Pendências" stacks={stacks} series={stackSeries} />,
    )
    expect(container.querySelectorAll('rect[data-segment]')).toHaveLength(2)
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      summarizeSeries('Pendências', stacks, stackSeries),
    )
  })
})

describe('Donut', () => {
  it('uma fatia por valor positivo e aria-label', () => {
    const slices = [
      { label: 'Usados', value: 3 },
      { label: 'Não usados', value: 1 },
    ]
    const { container } = render(<Donut title="Uso" slices={slices} />)
    expect(container.querySelectorAll('path[data-slice]')).toHaveLength(2)
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', summarizeBars('Uso', slices))
  })

  it('tudo zero: vazio', () => {
    render(<Donut title="Uso" slices={[{ label: 'Usados', value: 0 }]} />)
    expect(screen.getByText('Sem dados no período')).toBeInTheDocument()
  })
})

describe('tooltip', () => {
  it('barra: hover mostra título e valor, e sair esconde', () => {
    const { container } = render(
      <BarSeries title="Ranking" bars={[{ label: 'Parceiro A', value: 1500 }]} />,
    )
    expect(container.querySelector('[data-chart-tooltip]')).toBeNull()
    const bar = container.querySelector('rect[data-bar]') as Element
    fireEvent.pointerEnter(bar)
    const tip = container.querySelector('[data-chart-tooltip]') as HTMLElement
    expect(tip).toHaveTextContent('Parceiro A')
    expect(tip).toHaveTextContent('Ranking')
    expect(tip).toHaveTextContent('1.500')
    fireEvent.pointerLeave(bar, { pointerType: 'mouse' })
    expect(container.querySelector('[data-chart-tooltip]')).toBeNull()
  })

  it('linha: o tooltip lista todas as séries do mês', () => {
    const { container } = render(<LineSeries title="Vouchers" points={points} series={series} />)
    fireEvent.pointerEnter(container.querySelector('circle[data-point]') as Element)
    const tip = container.querySelector('[data-chart-tooltip]') as HTMLElement
    expect(tip).toHaveTextContent('jul/2026')
    expect(tip).toHaveTextContent('Emitidos')
    expect(tip).toHaveTextContent('Consumidos')
  })

  it('empilhada: mostra cada faixa e o total', () => {
    const stackSeries = [
      { key: 'a', label: '0-30 dias' },
      { key: 'b', label: '60+ dias' },
    ]
    const { container } = render(
      <StackedBar
        title="Pendências"
        stacks={[{ label: 'Extratos', values: { a: 3, b: 2 } }]}
        series={stackSeries}
      />,
    )
    fireEvent.pointerEnter(container.querySelector('rect[data-segment]') as Element)
    const tip = container.querySelector('[data-chart-tooltip]') as HTMLElement
    expect(tip).toHaveTextContent('Total')
    expect(tip).toHaveTextContent('5')
  })

  it('toque: mostra ao tocar, sobrevive ao pointerleave e some ao tocar fora', () => {
    const { container } = render(<Donut title="Uso" slices={[{ label: 'Usados', value: 3 }]} />)
    const slice = container.querySelector('path[data-slice]') as Element
    fireEvent.pointerDown(slice, { pointerType: 'touch' })
    fireEvent.pointerLeave(slice, { pointerType: 'touch' })
    expect(container.querySelector('[data-chart-tooltip]')).not.toBeNull()
    fireEvent.pointerDown(container.querySelector('svg') as Element, { pointerType: 'touch' })
    expect(container.querySelector('[data-chart-tooltip]')).toBeNull()
  })
})

describe('ChartStates', () => {
  it('carregando: status acessível, sem texto solto', () => {
    render(<ChartLoading height={140} label="Carregando série" />)
    expect(screen.getByRole('status', { name: 'Carregando série' })).toBeInTheDocument()
  })

  it('erro: alerta com a mensagem e "Tentar de novo" chama onRetry', () => {
    const onRetry = vi.fn()
    render(<ChartError message="Falhou." onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Falhou.')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe('responsividade', () => {
  it('visibleTicks: tudo cabe → todos; apertado → de N em N, começando pelo primeiro', () => {
    const keys = Array.from({ length: 12 }, (_, i) => `m${i}`)
    expect(visibleTicks(keys, 800)).toEqual(keys)
    expect(visibleTicks(keys, 300)).toEqual(['m0', 'm3', 'm6', 'm9'])
  })

  it('fitLabel: corta com reticências só quando não cabe', () => {
    expect(fitLabel('Parceiro A', 120)).toBe('Parceiro A')
    expect(fitLabel('Restaurante Muito Longo Ltda', 60)).toBe('Restauran…')
    expect(fitLabel('abcdefghij', 6)).toBe('abc…')
  })

  it('o viewBox acompanha a largura medida do card', () => {
    const original = globalThis.ResizeObserver
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ width: 360 } as DOMRect)
    globalThis.ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    } as unknown as typeof ResizeObserver
    try {
      const { container } = render(
        <BarSeries title="Ranking" bars={[{ label: 'Parceiro A', value: 5 }]} />,
      )
      expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 360 240')
    } finally {
      rectSpy.mockRestore()
      globalThis.ResizeObserver = original
    }
  })
})

describe('eixos', () => {
  it('rótulo do eixo esquerdo termina no eixo (não nasce sobre as barras)', () => {
    expect(axisLeftProps.tickLabelProps().textAnchor).toBe('end')
    expect(axisBottomProps.tickLabelProps().textAnchor).toBe('middle')
  })

  it('margem comporta o maior valor e as marcações têm teto', () => {
    expect(valueAxisWidth('R$ 8.000')).toBeGreaterThan(valueAxisWidth('20'))
    expect(valueAxisWidth('1')).toBe(44)
    expect(numericTicks(200)).toBe(2)
    expect(numericTicks(2000)).toBe(6)
  })
})
