import { Moon, Sun } from 'lucide-react'

interface ThemeToggleButtonProps {
  /** O tema aplicado agora; o ícone mostra o que o clique vai ativar. */
  theme: string
  toggleTheme: () => void
}

/** PP-749 — atalho claro/escuro no cabeçalho (mesmo estado da seção Aparência). */
export function ThemeToggleButton({ theme, toggleTheme }: ThemeToggleButtonProps) {
  const isDark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Alternar tema"
      aria-pressed={isDark}
      title={isDark ? 'Tema claro' : 'Tema escuro'}
      className="p-2.5 hover:bg-card rounded-xl border border-border text-text-muted hover:text-primary transition-all cursor-pointer active:scale-95"
    >
      {isDark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
    </button>
  )
}
