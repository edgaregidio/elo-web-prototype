import { useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  FileText,
  Home,
  Layers,
  type LucideIcon,
  ScanLine,
  Search,
  Users,
  X,
} from 'lucide-react'
import { usePermission } from '../../auth/hooks/use-permission'
import { PARTNER_HOME } from '../../auth/permissions/first-allowed-route'
import { PARTNER_ROUTES } from '../partner-routes'

interface PartnerNavProps {
  isOpen: boolean
  isRetracted: boolean
  toggleMobile: () => void
  toggleRetract: () => void
}

const ICONS: Record<string, LucideIcon> = {
  '/parceiro/validar': ScanLine,
  '/parceiro/validar/lote': Layers,
  '/parceiro/consultar': Search,
  '/parceiro/hoje': CalendarCheck,
  '/parceiro/extratos': FileText,
  '/parceiro/equipe': Users,
}

interface Item {
  to: string
  label: string
  icon: LucideIcon
  end: boolean
}

/**
 * Menu da área do parceiro (PP-535), no lugar do `SidebarLeft` quando
 * `usePartnerArea()`. Cada item só aparece com a flag da rota (`can`), nunca
 * por perfil; "Início" não pede permissão. Mesma moldura e tokens do
 * `SidebarLeft`.
 */
export function PartnerNav({ isOpen, isRetracted, toggleMobile, toggleRetract }: PartnerNavProps) {
  const { pathname } = useLocation()
  const { can } = usePermission()
  const items = useMemo<Item[]>(
    () => [
      { to: PARTNER_HOME, label: 'Início', icon: Home, end: true },
      ...PARTNER_ROUTES.filter((route) => can(route.requirement)).map((route) => ({
        to: route.path,
        label: route.menu.label,
        icon: ICONS[route.path] ?? Home,
        end: false,
      })),
    ],
    [can],
  )
  // Um só item ativo: o de caminho mais longo que casa (`/validar` × `/validar/lote`).
  const activeTo = items
    .filter(({ to, end }) => pathname === to || (!end && pathname.startsWith(`${to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to

  return (
    <>
      {isOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={toggleMobile} />
      )}

      <aside
        className={`
        fixed lg:static inset-y-0 left-0 z-50 bg-card border-r border-border py-9 px-6 flex flex-col transition-all duration-300
        ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        ${isRetracted ? 'lg:w-24' : 'lg:w-72'}
        w-72
      `}
      >
        <button
          type="button"
          aria-label={isRetracted ? 'Expandir menu' : 'Recolher menu'}
          onClick={toggleRetract}
          className="hidden lg:flex absolute -right-3 top-10 w-6 h-6 bg-primary text-white rounded-full items-center justify-center border-2 border-page z-50 hover:scale-110 transition-transform shadow-md cursor-pointer"
        >
          {isRetracted ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>

        <div
          className={`flex items-center gap-3 mb-12 ${isRetracted ? 'lg:justify-center' : 'justify-between'}`}
        >
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-10 h-10 flex-shrink-0 flex items-center justify-center overflow-hidden">
              <img
                src="/logo-vouncher.svg"
                className="w-full h-full object-contain dark:hidden"
                alt="Logo Light"
              />
              <img
                src="/icon-voucher-white.svg"
                className="w-full h-full object-contain hidden dark:block"
                alt="Logo Dark"
              />
            </div>
            <span
              className={`font-bold text-xl tracking-tight text-text-base whitespace-nowrap ${isRetracted ? 'lg:hidden' : 'block'}`}
            >
              Elo GAV
            </span>
          </div>
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={toggleMobile}
            className="lg:hidden p-1 text-text-muted hover:text-primary cursor-pointer"
          >
            <X size={24} />
          </button>
        </div>

        <nav className="flex-1 flex flex-col gap-2" aria-label="Menu do parceiro">
          {items.map(({ to, label, icon: Icon }) => {
            const active = to === activeTo
            return (
              <Link
                key={to}
                to={to}
                onClick={() => isOpen && toggleMobile()}
                title={isRetracted ? label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`flex cursor-pointer items-center rounded-xl font-medium transition-all px-4 py-3
                  ${isRetracted ? 'lg:justify-center' : 'gap-4'}
                  ${
                    active
                      ? 'bg-primary text-white shadow-lg shadow-primary/20'
                      : 'text-text-muted hover:bg-primary/10 hover:text-primary'
                  }
                `}
              >
                <span className="flex-shrink-0">
                  <Icon size={20} />
                </span>
                <span
                  className={`whitespace-nowrap font-sans ${isRetracted ? 'lg:hidden' : 'block'}`}
                >
                  {label}
                </span>
              </Link>
            )
          })}
        </nav>
      </aside>
    </>
  )
}
