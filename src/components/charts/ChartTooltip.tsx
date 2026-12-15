import type { TooltipTarget } from './chart-tooltip'

/** Mantém o balão inteiro dentro do card mesmo para marcas nas pontas. */
const EDGE = 14

export function ChartTooltip({
  target,
  width,
  height,
}: {
  target: TooltipTarget
  width: number
  height: number
}) {
  const left = Math.min(100 - EDGE, Math.max(EDGE, (target.x / width) * 100))
  const top = (target.y / height) * 100
  return (
    <div
      role="presentation"
      data-chart-tooltip
      className="pointer-events-none absolute z-10 w-max max-w-[16rem] -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg"
      style={{ left: `${left}%`, top: `calc(${top}% - 8px)` }}
    >
      <p className="mb-1 font-bold text-text-base">{target.title}</p>
      <ul className="flex flex-col gap-0.5">
        {target.rows.map((row) => (
          <li key={row.label} className="flex items-center gap-1.5 text-text-muted">
            {row.color && (
              <span
                className="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-sm"
                style={{ background: row.color }}
              />
            )}
            <span>{row.label}</span>
            <span className="ml-auto pl-3 font-bold tabular-nums text-text-base">{row.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
