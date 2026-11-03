import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Menu as MenuIcon, RefreshCw } from 'lucide-react'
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
  const queryClient = useQueryClient()
  const [isRefreshing, setIsRefreshing] = useState(false)
  // No celular a busca expandida toma a linha do cabeçalho e o ContextBar se
  // esconde até ela recolher, em vez de ser espremido a 0 px (I2, PP-98).
  const [isSearchExpanded, setIsSearchExpanded] = useState(false)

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
    <nav className="h-20 bg-page/80 backdrop-blur-md border-b border-border px-4 sm:px-6 md:px-10 flex items-center justify-between gap-2 sm:gap-3 sticky top-0 z-30">
      <div
        className={`flex items-center gap-2 sm:gap-4 min-w-0 ${isSearchExpanded ? 'flex-none sm:flex-1' : 'flex-1'}`}
      >
        <button onClick={toggleMobile} className="lg:hidden p-2 hover:bg-card rounded-lg">
          <MenuIcon size={24} />
        </button>

        {/* Contexto de trabalho (empresa/sala/período — PR 2). */}
        <div
          data-slot="context"
          className={`flex-1 min-w-0 ${isSearchExpanded ? 'hidden sm:block' : ''}`}
        >
          <ContextBar />
        </div>
      </div>

      <div
        className={`flex items-center gap-2 sm:gap-3 md:gap-6 ${isSearchExpanded ? 'flex-1 min-w-0 sm:flex-none' : ''}`}
      >
        <GlobalSearch onExpandedChange={setIsSearchExpanded} />

        {/* Botão de Refresh para recarregar as requisições ativas da tela atual */}
        <button
          type="button"
          onClick={handleRefresh}
          title="Atualizar dados da tela"
          className="p-2.5 hover:bg-card rounded-xl border border-border text-text-muted hover:text-primary transition-all cursor-pointer active:scale-95"
        >
          <RefreshCw size={20} className={isRefreshing ? 'animate-spin text-primary' : ''} />
        </button>

        <ThemeToggleButton theme={theme} toggleTheme={toggleTheme} />
        {/* O sino da caixa de notificações (PP-91). */}
        <NotificationBell />

        <AccountMenu theme={theme} toggleTheme={toggleTheme} />
      </div>
    </nav>
  )
}
