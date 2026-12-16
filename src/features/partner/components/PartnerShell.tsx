import { useEffect } from 'react'
import { Menu as MenuIcon } from 'lucide-react'
import { AccountMenu } from '../../../components/@core/AccountMenu'
import { ThemeToggleButton } from '../../../components/@core/ThemeToggleButton'
import { useAuth } from '../../auth/context/use-auth'
import { NotificationBell } from '../../notifications/components/NotificationBell'
import { PartnerNav } from './PartnerNav'

/**
 * Moldura das rotas `/parceiro/*` (PP-557). O `DefaultLayout` mantém a MESMA
 * árvore nos dois modos (central × parceiro) e só troca, em cada encaixe, o
 * componente da central pelo daqui — o `<Outlet />` não muda de lugar e a
 * página atual não remonta ao alternar. Por isso a moldura vem em peças:
 * `PartnerShell` (menu: lateral a partir de 768 px, gaveta abaixo),
 * `PartnerHeader` (cabeçalho curto) e `PARTNER_CONTENT_CLASS` (área de conteúdo).
 */

/** Largura máxima de leitura e respiro menor no celular (`p-4` até `sm`). */
export const PARTNER_MAIN_CLASS = 'p-4 sm:p-6 md:p-10'
export const PARTNER_CONTENT_CLASS = 'max-w-4xl mx-auto'

const DESKTOP_QUERY = '(min-width: 768px)'

interface PartnerShellProps {
  isOpen: boolean
  isRetracted: boolean
  toggleMobile: () => void
  toggleRetract: () => void
}

export function PartnerShell({ isOpen, toggleMobile, ...rest }: PartnerShellProps) {
  // Gaveta aberta e a tela cresce até 768 px (girar o tablet): fecha, senão o
  // foco ficaria preso num menu que virou a barra lateral.
  useEffect(() => {
    if (!isOpen || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(DESKTOP_QUERY)
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) toggleMobile()
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [isOpen, toggleMobile])

  return <PartnerNav isOpen={isOpen} toggleMobile={toggleMobile} {...rest} />
}

interface PartnerHeaderProps {
  isOpen: boolean
  toggleMobile: () => void
  theme: string
  toggleTheme: () => void
}

/** Antes do `/auth/me` (usuário lido do token) não há nome: cai no genérico. */
export function PartnerHeader({ isOpen, toggleMobile, theme, toggleTheme }: PartnerHeaderProps) {
  const { user } = useAuth()
  const name = user?.establishment?.name?.trim() || 'Área do parceiro'

  return (
    <header className="h-16 bg-surface/80 backdrop-blur-md border-b border-border px-4 sm:px-6 md:px-10 flex items-center justify-between gap-3 sticky top-0 z-30">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          aria-label="Abrir menu"
          aria-expanded={isOpen}
          onClick={toggleMobile}
          className="md:hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-card cursor-pointer"
        >
          <MenuIcon size={24} aria-hidden="true" />
        </button>
        <p className="truncate text-base font-bold text-text-base">{name}</p>
      </div>
      <div className="flex items-center gap-2 sm:gap-3">
        <NotificationBell />
        <ThemeToggleButton theme={theme} toggleTheme={toggleTheme} />
        <AccountMenu theme={theme} toggleTheme={toggleTheme} />
      </div>
    </header>
  )
}
