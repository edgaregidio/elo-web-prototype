import { Check } from 'lucide-react'

interface RoleCardProps {
  title: string
  label?: string
  description?: string
  disabled?: boolean
  selected: boolean
  onClick: () => void
}

export function RoleCard({
  title,
  label,
  description,
  selected,
  onClick,
  disabled = false,
}: RoleCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      disabled={disabled}
      className={`w-full disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer rounded-2xl border p-5 text-left transition-all shadow-sm active:scale-[0.99] ${
        selected
          ? 'border-primary bg-primary/10 shadow-primary/10'
          : 'border-border bg-card/40 hover:border-primary/40 hover:bg-primary/5'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-bold text-text-base">{label || title}</h3>
          {label && title !== label && (
            <p className="mt-0.5 truncate font-mono text-xs text-text-muted">{title}</p>
          )}
          {description && (
            <p className="mt-1.5 line-clamp-2 break-words text-xs text-text-muted">{description}</p>
          )}
        </div>

        <div
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all mt-0.5 ${
            selected ? 'border-primary bg-primary text-white' : 'border-border bg-page'
          }`}
        >
          <Check
            size={14}
            className={`transition-transform duration-200 stroke-[3] ${
              selected ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
            }`}
          />
        </div>
      </div>
    </button>
  )
}
