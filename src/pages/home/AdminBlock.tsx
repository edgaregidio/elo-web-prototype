import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Settings } from 'lucide-react'
import { type NavLeaf, visibleNav } from '../../components/@core/nav-items'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { contextHref } from '../../features/context/context-href'
import { useWorkContext } from '../../features/context/use-work-context'
import type { HomeWidgetId } from './home-plan'
import { HomeWidgets } from './HomeWidgets'

/**
 * As únicas áreas do menu cobertas pelos atalhos deste bloco (spec §3.1),
 * por prefixo de rota — não pelo rótulo do menu, que pode ser renomeado ou
 * acentuado de outro jeito em `nav-items.ts` sem nenhum erro de tipo.
 */
const ADMIN_ROUTE_PREFIXES = ['/usuarios', '/relatorios', '/brindes/']

function isAdminRoute(to: string): boolean {
  return ADMIN_ROUTE_PREFIXES.some((prefix) => to.startsWith(prefix))
}

/**
 * Bloco Administrativo do Início (PP-98/PP-106): atalhos para as folhas
 * visíveis de Administração/Relatórios/Brindes; indicadores do mês (emitidos,
 * consumidos + quantitativos, taxa de uso, repasse, estabelecimentos ATIVOS),
 * o mini-gráfico, as pendências de NF, os faturamentos recentes e os últimos
 * vouchers — cada um só com a flag que a rota dele exige (I4).
 */
export function AdminBlock({ widgets }: { widgets: HomeWidgetId[] }) {
  const { can } = usePermission()
  const { companyId, companyExplicit, period, unitIds } = useWorkContext()

  const shortcuts: NavLeaf[] = useMemo(() => {
    return visibleNav(can).flatMap((entry) => {
      if (entry.kind === 'leaf') return isAdminRoute(entry.to) ? [entry] : []
      return entry.children.filter((child) => isAdminRoute(child.to))
    })
  }, [can])

  return (
    <section className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-6 shadow-sm">
      <header className="flex items-center gap-3">
        <Settings className="text-primary" size={20} />
        <h2 className="font-semibold text-lg text-text-base uppercase tracking-tighter">
          Administrativo
        </h2>
      </header>

      {shortcuts.length > 0 && (
        <nav aria-label="Atalhos administrativos">
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shortcuts.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <Link
                  to={contextHref(to, { companyId, companyExplicit, period, unitIds }, can)}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-page p-4 text-sm font-semibold text-text-base shadow-2xs transition-colors hover:border-primary hover:text-primary"
                >
                  <Icon size={18} className="flex-shrink-0 text-primary" />
                  <span>{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <HomeWidgets block="admin" widgets={widgets} />
    </section>
  )
}
