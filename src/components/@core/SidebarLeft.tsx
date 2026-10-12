import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  Store,
  Ticket,
  ClipboardCheck,
  Gift,
  Building2,
  Heart,
  BadgeCheck,
  ShieldCheck,
  Settings,
  ScrollText,
  CalendarCheck,
  LogOut,
  ChevronLeft,
  ChevronRight,
  X,
  AlertCircle,
  UserCog,
  SlidersHorizontal,
  RefreshCw,
} from 'lucide-react'
import { useAuth } from '../../features/auth/context/use-auth'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { BENEFICIARY_LIST_PRESETS } from '../../features/beneficiaries/components/beneficiary-list-presets'
import { ROUTE_PERMISSIONS } from '../../features/auth/permissions/route-permissions'
import { useEscapeKey } from '../../hooks/use-escape-key'

interface SidebarLeftProps {
  isOpen: boolean
  isRetracted: boolean
  toggleMobile: () => void
  toggleRetract: () => void
}

interface MenuItem {
  icon: React.ReactNode
  label: string
  path: string
}

export function SidebarLeft({
  isOpen,
  isRetracted,
  toggleMobile,
  toggleRetract,
}: SidebarLeftProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { logout } = useAuth()
  const { can, isPagana, user } = usePermission()
  // Pedidos de permissão temporária só existem para contas da central: para
  // quem é de um estabelecimento a lista viria sempre vazia.
  const isCentral = !(user?.establishment?.id ?? user?.establishmentId)
  const [showLogoutModal, setShowLogoutModal] = useState(false)

  useEscapeKey(() => setShowLogoutModal(false), showLogoutModal)

  const allMenuItems: MenuItem[] = [
    {
      icon: <LayoutDashboard size={20} />,
      label: 'Dashboard',
      path: '/dashboard',
    },
    ...(isPagana ? [{ icon: <Settings size={20} />, label: 'Perfis', path: '/profiles' }] : []),
    { icon: <Users size={20} />, label: 'Usuários', path: '/users' },
    ...(isCentral
      ? [{ icon: <ClipboardCheck size={20} />, label: 'Solicitações', path: '/grant-requests' }]
      : []),
    {
      icon: <Store size={20} />,
      label: 'Parceiros',
      path: '/partners',
    },
    {
      icon: <Gift size={20} />,
      label: 'Benefícios',
      path: '/benefits',
    },
    {
      icon: <Building2 size={20} />,
      label: 'Brindes · PJ',
      path: BENEFICIARY_LIST_PRESETS.pj.path,
    },
    {
      icon: <Heart size={20} />,
      label: 'Brindes · Casais',
      path: BENEFICIARY_LIST_PRESETS.casais.path,
    },
    {
      icon: <BadgeCheck size={20} />,
      label: 'Brindes · Funcionários',
      path: BENEFICIARY_LIST_PRESETS.funcionarios.path,
    },
    { icon: <Ticket size={20} />, label: 'Vouchers', path: '/vouchers' },
    {
      icon: <ShieldCheck size={20} />,
      label: 'Verificação',
      path: '/verification',
    },
    // PP-345: recorte global e política no mesmo item. Quem vê é decidido
    // pelo `ROUTE_PERMISSIONS` (o filtro abaixo), como os demais.
    {
      icon: <SlidersHorizontal size={20} />,
      label: 'Sincronização com o TSE',
      path: '/sync-config',
    },
    { icon: <UserCog size={20} />, label: 'Minha conta', path: '/conta' },
    {
      icon: <ScrollText size={20} />,
      label: 'Extrato Detalhado',
      path: '/financeiro/detalhado',
    },
    {
      icon: <CalendarCheck size={20} />,
      label: 'Fechamento Mensal',
      path: '/financeiro/fechamento',
    },
    // Superadmin Pagana com `canReplayTseRecords` (PP-344): o mesmo critério do
    // guarda da rota e da API.
    ...(isPagana && can('canReplayTseRecords')
      ? [
          {
            icon: <RefreshCw size={20} />,
            label: 'Reenviar do TSE',
            path: '/sincronizacao/reenviar-tse',
          },
        ]
      : []),
  ]

  const menuItems = allMenuItems.filter((item) => {
    const requirement = ROUTE_PERMISSIONS.find((entry) => entry.path === item.path)?.requirement
    return !requirement || can(requirement)
  })

  const handleConfirmLogout = () => {
    setShowLogoutModal(false)
    logout()
    navigate('/login', { replace: true })
  }

  const handleNavigation = (path: string) => {
    navigate(path)
    if (isOpen) toggleMobile()
  }

  return (
    <>
      {showLogoutModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowLogoutModal(false)}
          />

          <div className="relative bg-page w-full max-w-sm rounded-3xl p-8 shadow-2xl border border-border animate-in zoom-in duration-200">
            <div className="flex flex-col items-center text-center gap-6">
              <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center">
                <AlertCircle size={32} />
              </div>

              <div>
                <h3 className="text-xl font-bold text-text-base">Deseja realmente sair?</h3>
                <p className="text-text-muted mt-2">
                  Você precisará fazer login novamente para acessar o portal.
                </p>
              </div>

              <div className="flex flex-col w-full gap-3">
                <button
                  onClick={handleConfirmLogout}
                  className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-4 rounded-2xl transition-colors cursor-pointer"
                >
                  Sim, encerrar sessão
                </button>
                <button
                  onClick={() => setShowLogoutModal(false)}
                  className="w-full bg-card hover:bg-border text-text-base font-bold py-4 rounded-2xl transition-colors border border-border cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
          onClick={toggleRetract}
          className={`
            hidden lg:flex absolute -right-3 top-10 w-6 h-6 bg-primary text-white rounded-full items-center justify-center border-2 border-page z-50 
            hover:scale-110 transition-transform shadow-md cursor-pointer
          `}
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
            onClick={toggleMobile}
            className="lg:hidden p-1 text-text-muted hover:text-primary cursor-pointer"
          >
            <X size={24} />
          </button>
        </div>

        <nav className="flex-1 flex flex-col gap-2">
          {menuItems.map((item, index) => {
            const isActive = location.pathname === item.path

            return (
              <button
                key={index}
                onClick={() => handleNavigation(item.path)}
                title={isRetracted ? item.label : ''}
                className={`flex cursor-pointer items-center rounded-xl font-medium transition-all px-4 py-3
                  ${isRetracted ? 'lg:justify-center' : 'gap-4'}
                  ${
                    isActive
                      ? 'bg-primary text-white shadow-lg shadow-primary/20'
                      : 'text-text-muted hover:bg-primary/10 hover:text-primary'
                  }
                `}
              >
                <div className="flex-shrink-0">{item.icon}</div>
                <span
                  className={`whitespace-nowrap font-sans ${isRetracted ? 'lg:hidden' : 'block'}`}
                >
                  {item.label}
                </span>
              </button>
            )
          })}
        </nav>

        <button
          onClick={() => setShowLogoutModal(true)}
          className={`flex cursor-pointer items-center text-text-muted hover:text-red-500 transition-colors mt-auto font-medium px-4 py-3
          ${isRetracted ? 'lg:justify-center' : 'gap-4'}
        `}
        >
          <div className="flex-shrink-0">
            <LogOut size={20} />
          </div>
          <span className={`whitespace-nowrap font-sans ${isRetracted ? 'lg:hidden' : 'block'}`}>
            Sair
          </span>
        </button>
      </aside>
    </>
  )
}
