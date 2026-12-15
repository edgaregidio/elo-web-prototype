import { HandCoins } from 'lucide-react'
import type { HomeWidgetId } from './home-plan'
import { HomeWidgets } from './HomeWidgets'

/**
 * Bloco Financeiro do Início (PP-106 AC1): repasse do mês, pendente de
 * pagamento e aging; a fila por status com contadores que abrem a aba da
 * `/financeiro` (`?status=<aba>`); os extratos mudados recentemente.
 */
export function FinanceBlock({ widgets }: { widgets: HomeWidgetId[] }) {
  return (
    <section className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-6 shadow-sm">
      <header className="flex items-center gap-3">
        <HandCoins className="text-primary" size={20} />
        <h2 className="font-semibold text-lg text-text-base uppercase tracking-tighter">Financeiro</h2>
      </header>
      <HomeWidgets block="finance" widgets={widgets} />
    </section>
  )
}
