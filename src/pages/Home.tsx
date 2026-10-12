import { Link } from 'react-router-dom'
import { usePermission } from '../features/auth/hooks/use-permission'
import { type NavLeaf, visibleNav } from '../components/@core/nav-items'
import { PageHeader } from '../components/@core/PageHeader'

/** Placeholder: shortcuts to every page the account can open. */
export function Home() {
  const { can, isCentral } = usePermission()
  const shortcuts: NavLeaf[] = visibleNav(can, isCentral)
    .flatMap((entry) => (entry.kind === 'leaf' ? [entry] : entry.children))
    .filter((leaf) => leaf.to !== '/')

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader breadcrumb={[{ label: 'Início', to: '/' }]} title="Início" />

      <nav aria-label="Atalhos">
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shortcuts.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <Link
                to={to}
                className="flex items-center gap-4 rounded-3xl border border-border bg-card p-5 font-bold text-text-base shadow-sm transition-colors hover:border-primary hover:text-primary"
              >
                <Icon size={22} className="flex-shrink-0 text-primary" />
                <span>{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
