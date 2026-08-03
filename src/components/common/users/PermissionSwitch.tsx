interface PermissionSwitchProps {
  label: string;
  checked: boolean;
  onChange?: (value: boolean) => void;
  disabled?: boolean;
  readOnly?: boolean;
}

export function PermissionSwitch({
  label,
  checked,
  onChange,
  disabled = false,
  readOnly = false,
}: PermissionSwitchProps) {
  const isInteractive = !disabled && !readOnly && Boolean(onChange);

  return (
    <div className="flex items-center justify-between rounded-xl border border-border bg-card/40 p-4 transition-colors">
      <span className="font-medium text-text-base">{label}</span>

      <button
        type="button"
        disabled={!isInteractive}
        onClick={() => isInteractive && onChange?.(!checked)}
        className={`relative h-7 w-12 rounded-full transition-all ${
          isInteractive ? "cursor-pointer" : "cursor-not-allowed opacity-80"
        } ${
          checked ? "bg-primary" : "bg-text-muted/30"
        }`}
      >
        <div
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition ${
            checked ? "left-6" : "left-1"
          }`}
        />
      </button>
    </div>
  );
}

