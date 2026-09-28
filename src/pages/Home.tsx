import { Link } from 'react-router-dom'
import { usePermission } from '../features/auth/hooks/use-permission'
import { type NavLeaf, visibleNav } from '../components/@core/nav-items'

/** Placeholder: shortcuts to every page the account can open. */
export function Home() {
  const { can } = usePermission()
  const shortcuts: NavLeaf[] = visibleNav(can)
    .flatMap((entry) => (entry.kind === 'leaf' ? [entry] : entry.children))
    .filter((leaf) => leaf.to !== '/')

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">Início</h1>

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
