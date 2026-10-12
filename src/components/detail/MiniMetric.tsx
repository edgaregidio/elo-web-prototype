export function MiniMetric({
  label,
  value,
  highlight = false,
}: {
  label: string
  value: string
  highlight?: boolean
}) {
  return (
    <div
      className={`rounded-2xl border p-3 ${
        highlight ? 'border-primary bg-primary/5' : 'border-border/50 bg-page/50'
      }`}
    >
      <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">{label}</p>
      <p className="text-sm font-black text-text-base mt-1">{value}</p>
    </div>
  )
}
