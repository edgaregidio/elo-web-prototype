import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import { LayoutDashboard, LogOut, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../features/auth/context/use-auth'
import { useLogoutConfirm } from '../../hooks/use-logout-confirm'
import { LogoutConfirmModal } from './LogoutConfirmModal'

const ITEM_CLASS =
  'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold text-text-base text-left cursor-pointer data-focus:bg-primary/10 data-focus:text-primary outline-none'

/**
 * O menu drop-down na identificação do usuário no topo (PP-258), no lugar do
 * avatar/nome antes não clicáveis. `Menu` do Headless UI (não `Popover`,
 * usado por `ScopeSummary` ao lado): é lista de AÇÕES, então precisa de
 * navegação por seta/Enter — o que `Menu` cobre de fábrica e `Popover` não.
 */
export function UserMenu({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const logoutConfirm = useLogoutConfirm()

  const userName = user?.name || 'Usuário'
  const userRole =
    typeof user?.role === 'object' && user?.role !== null
      ? (user.role as { label?: string; name?: string }).label ||
        (user.role as { label?: string; name?: string }).name ||
        'Usuário'
      : typeof user?.role === 'string'
        ? user.role
        : 'Usuário'

  return (
    <>
      <Menu as="div" className="relative">
        <MenuButton className="flex items-center gap-3 outline-none cursor-pointer">
          {children}
        </MenuButton>
        <MenuItems
          anchor="bottom end"
          className="z-50 mt-2 w-64 rounded-2xl border border-border bg-card p-2 shadow-xl"
        >
          <div className="px-3 py-2.5 border-b border-border/60 mb-1">
            <p className="text-sm font-bold text-text-base truncate">{userName}</p>
            {user?.email && (
              <p className="text-xs text-text-muted font-medium truncate">{user.email}</p>
            )}
            <p className="text-[10px] text-text-muted uppercase font-bold tracking-tighter mt-0.5">
              {userRole}
            </p>
          </div>

          <MenuItem>
            <button type="button" onClick={() => navigate('/meu-painel')} className={ITEM_CLASS}>
              <LayoutDashboard size={16} />
              Meu painel
            </button>
          </MenuItem>
          <MenuItem>
            <button
              type="button"
              onClick={() => navigate('/meu-painel/seguranca')}
              className={ITEM_CLASS}
            >
              <ShieldCheck size={16} />
              Segurança
            </button>
          </MenuItem>

          <div className="my-1 border-t border-border/60" />

          <MenuItem>
            <button
              type="button"
              onClick={logoutConfirm.show}
              className={`${ITEM_CLASS} text-red-500 data-focus:bg-red-500/10 data-focus:text-red-600`}
            >
              <LogOut size={16} />
              Sair
            </button>
          </MenuItem>
        </MenuItems>
      </Menu>

      {logoutConfirm.open && (
        <LogoutConfirmModal onConfirm={logoutConfirm.confirm} onCancel={logoutConfirm.cancel} />
      )}
    </>
  )
}
