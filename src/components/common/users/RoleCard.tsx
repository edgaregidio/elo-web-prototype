import { Check } from "lucide-react";

interface RoleCardProps {
  title: string;
  description: string;
  selected: boolean;
  onClick: () => void;
}

export function RoleCard({
  title,
  description,
  selected,
  onClick,
}: RoleCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`w-full cursor-pointer rounded-2xl border p-5 text-left transition-all shadow-sm active:scale-[0.99] ${
        selected
          ? 'border-primary bg-primary/10 shadow-primary/10'
          : 'border-border bg-card/40 hover:border-primary/40 hover:bg-primary/5'
      }`}
    >
      <div className="flex items-center justify-between gap-4">
        <h3 className="font-bold text-text-base">{title}</h3>

        <div
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all ${
            selected
              ? 'border-primary bg-primary text-white'
              : 'border-border bg-page'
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

      <p className="mt-2 text-sm font-medium leading-relaxed text-text-muted">
        {description}
      </p>
    </button>
  );
}
