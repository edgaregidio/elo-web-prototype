import { Check, X } from 'lucide-react'

interface PermissionSwitchProps {
  label?: string
  checked: boolean
  onChange?: (value: boolean) => void
  disabled?: boolean
  readOnly?: boolean
}

export function PermissionSwitch({
  label,
  checked,
  onChange,
  disabled = false,
  readOnly = false,
}: PermissionSwitchProps) {
  const isInteractive = !disabled && !readOnly && Boolean(onChange)

  return (
    <div
      className={`flex items-center ${label ? 'justify-between' : 'justify-end'} rounded-xl border border-border bg-card/40 p-4 transition-colors`}
    >
      {label && <span className="font-medium text-text-base">{label}</span>}

      <button
        type="button"
        disabled={!isInteractive}
        onClick={() => isInteractive && onChange?.(!checked)}
        className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full transition-colors duration-300 focus:outline-none ${
          isInteractive ? 'cursor-pointer' : 'cursor-not-allowed opacity-80'
        } ${checked ? 'bg-primary' : 'bg-border'}`}
      >
        <span
          className={`flex h-5 w-5 transform items-center justify-center rounded-full bg-white text-slate-800 shadow-md transition-transform duration-300 ${
            checked ? 'translate-x-7' : 'translate-x-1'
          }`}
        >
          {checked ? (
            <Check size={12} className="text-primary stroke-[3]" />
          ) : (
            <X size={10} className="text-text-muted stroke-[2.5]" />
          )}
        </span>
      </button>
    </div>
  )
}
