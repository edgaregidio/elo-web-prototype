import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BarSeries } from './BarSeries'
import { Donut } from './Donut'
import { LineSeries } from './LineSeries'
import { StackedBar } from './StackedBar'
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
