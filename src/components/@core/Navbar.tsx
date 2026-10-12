import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Search, Moon, Sun, Menu as MenuIcon, RefreshCw } from 'lucide-react'
import { useAuth } from '../../features/auth/context/use-auth'
import { ScopeSummary } from '../../features/auth/components/ScopeSummary'
import { UserMenu } from './UserMenu'

interface NavbarProps {
  toggleMobile: () => void
  theme: string
  toggleTheme: () => void
}

export function Navbar({ toggleMobile, theme, toggleTheme }: NavbarProps) {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const [isRefreshing, setIsRefreshing] = useState(false)

  const userName = user?.name || 'Usuário'
  const userRole =
    typeof user?.role === 'object' && user?.role !== null
      ? (user.role as { label?: string; name?: string }).label ||
        (user.role as { label?: string; name?: string }).name ||
        'Usuário'
      : typeof user?.role === 'string'
        ? user.role
        : 'Usuário'
  const avatarUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(userName)}&background=820AD1&color=fff`

  const handleRefresh = async () => {
    setIsRefreshing(true)
    try {
      await queryClient.refetchQueries({
        type: 'active',
        predicate: (query) => {
          const rootKey = String(query.queryKey[0] ?? '').toLowerCase()
          return !rootKey.includes('health')
        },
      })
    } finally {
      setTimeout(() => {
        setIsRefreshing(false)
      }, 500)
    }
  }

  return (
    <nav className="h-20 bg-page/80 backdrop-blur-md border-b border-border px-6 md:px-10 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-4">
        <button onClick={toggleMobile} className="lg:hidden p-2 hover:bg-card rounded-lg">
          <MenuIcon size={24} />
        </button>
        <div className="hidden md:flex items-center gap-3 bg-input px-4 py-2 rounded-xl border border-border w-96 transition-all focus-within:border-primary">
          <Search size={18} className="text-text-muted" />
          <input
            type="text"
            placeholder="Buscar parceiros ou vouchers..."
            className="bg-transparent outline-none w-full text-sm text-text-base placeholder:text-text-muted/50"
          />
        </div>
      </div>

      <div className="flex items-center gap-3 md:gap-6">
        <button
          onClick={toggleTheme}
          className="p-2.5 hover:bg-card rounded-xl border border-border text-text-muted transition-all cursor-pointer"
          title="Alternar tema"
        >
          {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
        </button>

        {/* Botão de notificações comentado */}
        {/* 
        <div className="relative p-2.5 hover:bg-card rounded-xl border border-border text-text-muted cursor-pointer">
          <Bell size={20} />
          <span className="absolute top-2 right-2 w-2 h-2 bg-primary rounded-full border-2 border-page"></span>
        </div>
        */}

        {/* Botão de Refresh para recarregar as requisições ativas da tela atual */}
        <button
          type="button"
          onClick={handleRefresh}
          title="Atualizar dados da tela"
          className="p-2.5 hover:bg-card rounded-xl border border-border text-text-muted hover:text-primary transition-all cursor-pointer active:scale-95"
        >
          <RefreshCw size={20} className={isRefreshing ? 'animate-spin text-primary' : ''} />
        </button>

        {/* `ScopeSummary` fica FORA do botão do menu: ela própria pode ser um
            `<Popover>` (conta com várias empresas) e um botão dentro de outro
            botão quebra o HTML e os dois cliques (abrir o menu, abrir o
            escopo) colidiriam. */}
        <div className="flex flex-col items-end border-l border-border pl-6 ml-3">
          <UserMenu>
            <div className="flex items-center gap-3">
              <div className="text-right hidden sm:block max-w-64">
                <p className="text-sm font-bold leading-tight">{userName}</p>
                <p className="text-[10px] text-text-muted uppercase font-bold tracking-tighter">
                  {userRole}
                </p>
              </div>
              <div className="w-10 h-10 rounded-full bg-primary/20 border-2 border-primary overflow-hidden">
                <img src={avatarUrl} alt={`Avatar de ${userName}`} />
              </div>
            </div>
          </UserMenu>
          <ScopeSummary />
        </div>
      </div>
    </nav>
  )
}
