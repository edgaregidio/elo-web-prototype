// import { useState } from 'react'
// import { useQueryClient } from '@tanstack/react-query'
// import { Menu as MenuIcon, RefreshCw } from 'lucide-react'
import { Menu as MenuIcon } from 'lucide-react'
import { AccountMenu } from './AccountMenu'
import { ThemeToggleButton } from './ThemeToggleButton'
import { GlobalSearch } from './GlobalSearch'
import { ContextBar } from '../../features/context/ContextBar'
import { NotificationBell } from '../../features/notifications/components/NotificationBell'

interface NavbarProps {
  toggleMobile: () => void
  theme: string
  toggleTheme: () => void
}

export function Navbar({ toggleMobile, theme, toggleTheme }: NavbarProps) {
  /* Botão de reload desativado temporariamente (mantido comentado para decisão futura):
  const queryClient = useQueryClient()
  const [isRefreshing, setIsRefreshing] = useState(false)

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
  */

  return (
    <nav className="h-16 sm:h-20 bg-page/80 backdrop-blur-md border-b border-border px-4 sm:px-6 xl:px-10 flex items-center justify-between gap-3 sticky top-0 z-30">
      <div className="flex items-center gap-2 sm:gap-4 min-w-0 xl:flex-1">
        <button
          type="button"
          onClick={toggleMobile}
          aria-label="Abrir menu"
          className="lg:hidden p-2 hover:bg-card rounded-xl text-text-base cursor-pointer"
        >
          <MenuIcon size={22} />
        </button>

        {/* Contexto de trabalho (empresa/sala/período): no desktop fica na Navbar;
            em mobile e tablet (< xl) vai para o rodapé da Sidebar. */}
        <div data-slot="context" className="hidden xl:block flex-1 min-w-0">
          <ContextBar />
        </div>
      </div>

      <div className="flex flex-1 xl:flex-none items-center justify-end gap-2.5 sm:gap-3 min-w-0">
        <GlobalSearch />

        {/* Botão de Refresh comentado temporariamente conforme definição de UX:
        <button
          type="button"
          onClick={handleRefresh}
          title="Atualizar dados da tela"
          className="p-2.5 hover:bg-card rounded-xl border border-border text-text-muted hover:text-primary transition-all cursor-pointer active:scale-95"
        >
          <RefreshCw size={20} className={isRefreshing ? 'animate-spin text-primary' : ''} />
        </button>
        */}

        {/* Tema e Notificações ficam na Navbar apenas em desktop (xl+);
            em mobile e tablet (< xl) ficam no rodapé da Sidebar. */}
        <div className="hidden xl:flex items-center gap-3">
          <ThemeToggleButton theme={theme} toggleTheme={toggleTheme} />
          <NotificationBell />
        </div>

        <AccountMenu theme={theme} toggleTheme={toggleTheme} />
      </div>
    </nav>
  )
}
