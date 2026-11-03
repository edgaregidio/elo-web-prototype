import { ImageIcon, LayoutDashboard, Palette, Phone, ShieldCheck } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'

const SECTIONS = [
  { to: '/meu-painel', label: 'Visão geral', icon: LayoutDashboard, end: true },
  { to: '/meu-painel/seguranca', label: 'Segurança', icon: ShieldCheck, end: false },
  { to: '/meu-painel/dados', label: 'Dados pessoais', icon: Phone, end: false },
  { to: '/meu-painel/avatar', label: 'Avatar', icon: ImageIcon, end: false },
  { to: '/meu-painel/aparencia', label: 'Aparência', icon: Palette, end: false },
]

/**
 * Seções futuras do painel (PP-258 deixou o espaço na navegação). "Dados pessoais"
 * (telefone, PP-747), "Avatar" (PP-736) e "Aparência" (PP-749) já são seções;
 * "Notificações" entra em tarefa própria. Sem `to`: não navegam, só sinalizam que o painel foi desenhado
 * pra crescer.
 */
const FUTURE_SECTIONS = ['Notificações']

/**
 * `/meu-painel` (PP-258): navegação lateral por seção, preparada pra
 * crescer. Mesma árvore pra Visão geral e Segurança — `<Outlet/>` troca só o
 * conteúdo.
 */
export function UserPanelLayout() {
  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div>
        <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
          Meu painel
        </h1>
        <p className="text-sm md:text-base text-text-muted font-medium mt-1">
          Seus dados, acesso e segurança da conta.
        </p>
      </div>

      <div className="flex flex-col md:flex-row gap-6 md:gap-8">
        <nav
          aria-label="Seções do painel"
          className="flex md:flex-col gap-1 md:w-56 shrink-0 overflow-x-auto"
        >
          {SECTIONS.map((section) => (
            <NavLink
              key={section.to}
              to={section.to}
              end={section.end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-bold whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-primary text-white shadow-lg shadow-primary/20'
                    : 'text-text-muted hover:bg-primary/10 hover:text-primary'
                }`
              }
            >
              <section.icon size={18} />
              {section.label}
            </NavLink>
          ))}
          {FUTURE_SECTIONS.map((label) => (
            <span
              key={label}
              aria-disabled="true"
              className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-bold whitespace-nowrap text-text-muted/40 cursor-not-allowed"
              title="Em breve"
            >
              {label}
            </span>
          ))}
        </nav>

        <div className="flex-1 min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
