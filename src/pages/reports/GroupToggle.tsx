/** Um seletor de agrupamento em botões; opção desabilitada mostra o porquê. */
export function GroupToggle({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: { value: string; label: string; disabledReason?: string }[]
  onChange: (value: string) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-bold uppercase tracking-wider text-text-muted">{label}</span>
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={Boolean(option.disabledReason)}
            title={option.disabledReason}
            onClick={() => onChange(option.value)}
            className={`rounded-2xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
              active
                ? 'border-primary bg-primary text-white'
                : 'border-border text-text-base hover:border-primary'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
