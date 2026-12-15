import { useTheme } from '../../../providers/use-theme'
import type { ThemePreference } from '../../../lib/theme'

const OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string; hint: string }> = [
  { value: 'light', label: 'Claro', hint: 'Fundo claro sempre.' },
  { value: 'dark', label: 'Escuro', hint: 'Fundo escuro sempre.' },
  { value: 'system', label: 'Sistema', hint: 'Segue a configuração do seu dispositivo.' },
]

/** PP-749 — "Aparência" em `/conta`: o mesmo estado do botão do cabeçalho. */
export function AppearanceSection() {
  const { preference, setPreference } = useTheme()

  return (
    <section
      aria-labelledby="account-appearance-title"
      className="rounded-3xl border border-border bg-card p-8 shadow-sm"
    >
      <fieldset className="flex flex-col gap-3">
        <legend
          id="account-appearance-title"
          className="mb-3 text-lg font-semibold uppercase tracking-tighter text-text-base"
        >
          Aparência
        </legend>
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border bg-page px-4 py-3 has-[:checked]:border-primary"
          >
            <input
              type="radio"
              name="theme-preference"
              value={option.value}
              checked={preference === option.value}
              onChange={() => setPreference(option.value)}
              className="mt-1 accent-primary"
            />
            <span className="flex flex-col">
              <span className="font-bold text-text-base">{option.label}</span>
              <span className="text-sm font-medium text-text-muted">{option.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </section>
  )
}
