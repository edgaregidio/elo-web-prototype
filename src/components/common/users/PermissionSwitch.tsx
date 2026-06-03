interface PermissionSwitchProps {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}

export function PermissionSwitch({
  label,
  checked,
  onChange,
}: PermissionSwitchProps) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-border bg-card/40 p-4 transition-colors">
      <span className="font-medium text-text-base">{label}</span>

      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 cursor-pointer rounded-full transition-all ${
          checked ? "bg-primary" : "bg-text-muted/30 hover:bg-text-muted/40"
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
