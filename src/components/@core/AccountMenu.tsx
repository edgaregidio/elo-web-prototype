import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Bell,
  Download,
  LogOut,
  Moon,
  Share,
  SquarePlus,
  Sun,
  UserCog,
} from 'lucide-react'
import { useAuth } from '../../features/auth/context/use-auth'
import { ScopeSummary } from '../../features/auth/components/ScopeSummary'
import { usePartnerArea } from '../../features/auth/permissions/use-partner-area'
import { useInstallPrompt } from '../../pwa/useInstallPrompt'
import { Dialog } from '../common/Dialog'
import { useEscapeKey } from '../../hooks/use-escape-key'
import { initialsOf } from '../../features/account-settings/initials'
import type { UserRoleType } from '../../features/auth/types/auth.types'

interface AccountMenuProps {
  theme: string
  toggleTheme: () => void
}

function roleLabelOf(role: UserRoleType | undefined): string {
  if (typeof role === 'string' && role) return role
  if (role && typeof role === 'object') {
    return (role as { label?: string; name?: string }).label || role.name || 'Usuário'
  }
  return 'Usuário'
}

/**
 * Botão de iniciais no cabeçalho que abre o menu de conta: tema, "Minha
 * conta" (PP-45, troca a própria senha) e sair (a confirmação que antes
 * vivia na sidebar). Na área do parceiro ganha "Instalar o app" (PP-687).
 */
export function AccountMenu({ theme, toggleTheme }: AccountMenuProps) {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null)
  const [showIosInstructions, setShowIosInstructions] = useState(false)
  const partnerArea = usePartnerArea()
  const { canPrompt, isIos, isInstalled, prompt } = useInstallPrompt()
  // Só no modo parceiro; instalado (standalone) ou navegador sem suporte (sem
  // prompt nativo e fora do Safari do iOS): o item nem aparece.
  const showInstall = partnerArea && !isInstalled && (canPrompt || isIos)

  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const firstMenuItemRef = useRef<HTMLButtonElement>(null)
  const cancelLogoutRef = useRef<HTMLButtonElement>(null)

  const userName = user?.name || 'Usuário'
  const userRole = roleLabelOf(user?.role)
  const avatarUrl = user?.avatarUrl?.trim() || null

  const closeMenuToTrigger = useCallback(() => {
    setIsOpen(false)
    triggerRef.current?.focus()
  }, [])
  useEscapeKey(closeMenuToTrigger, isOpen)

  // O menu não é filho do gatilho no fluxo de foco por Tab por acidente —
  // é: ao abrir, o foco vai para o primeiro item (mesmo padrão do "Mais
  // ações" de BeneficiaryList); ao fechar pelo teclado, volta ao gatilho.
  useEffect(() => {
    if (isOpen) firstMenuItemRef.current?.focus()
  }, [isOpen])

  // Clique fora fecha.
  useEffect(() => {
    if (!isOpen) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target)) return
      if (triggerRef.current?.contains(target)) return
      setIsOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [isOpen])

  // ArrowDown/ArrowUp movem o foco entre os `menuitem`s (o que `role="menu"`
  // promete); Tab fecha o menu em vez de deixá-lo aberto atrás do foco, que
  // segue seu curso normal para o próximo elemento focável da página.
  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') {
      setIsOpen(false)
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    )
    if (items.length === 0) return
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
    const delta = event.key === 'ArrowDown' ? 1 : -1
    const nextIndex = (currentIndex + delta + items.length) % items.length
    items[nextIndex]?.focus()
  }

  const closeLogoutConfirmToTrigger = useCallback(() => {
    setShowLogoutConfirm(false)
    triggerRef.current?.focus()
  }, [])
  useEscapeKey(closeLogoutConfirmToTrigger, showLogoutConfirm)

  // Ao abrir a confirmação, o foco vai para "Cancelar" — a escolha que não
  // encerra a sessão — como a reclassificação de beneficiários faz.
  useEffect(() => {
    if (showLogoutConfirm) cancelLogoutRef.current?.focus()
  }, [showLogoutConfirm])

  const handleOpenLogoutConfirm = () => {
    setIsOpen(false)
    setShowLogoutConfirm(true)
  }

  const handleInstall = () => {
    if (canPrompt) {
      // O item some do DOM ao fechar o menu: o foco volta ao botão da conta, como no Esc.
      closeMenuToTrigger()
      void prompt()
      return
    }
    setIsOpen(false)
    setShowIosInstructions(true)
  }

  const handleConfirmLogout = () => {
    setShowLogoutConfirm(false)
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="Menu da conta"
        className="w-10 h-10 rounded-full bg-primary/20 border-2 border-primary flex items-center justify-center overflow-hidden text-sm font-semibold text-primary cursor-pointer"
      >
        {avatarUrl && failedAvatar !== avatarUrl ? (
          <img
            src={avatarUrl}
            alt=""
            onError={() => setFailedAvatar(avatarUrl)}
            className="w-full h-full rounded-full object-cover"
          />
        ) : (
          initialsOf(userName)
        )}
      </button>

      {isOpen && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Menu da conta"
          onKeyDown={handleMenuKeyDown}
          className="absolute right-0 mt-2 w-64 rounded-2xl border border-border bg-card p-1.5 shadow-xl z-50"
        >
          <div className="px-3 py-2 mb-1 border-b border-border flex flex-col items-start gap-0.5">
            <p className="text-sm font-bold text-text-base truncate w-full">{userName}</p>
            <p className="text-[10px] text-text-muted uppercase font-bold tracking-tighter">
              {userRole}
            </p>
            <ScopeSummary />
          </div>

          <button
            type="button"
            ref={firstMenuItemRef}
            role="menuitem"
            onClick={toggleTheme}
            className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-text-base hover:bg-primary/10 cursor-pointer"
          >
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            {theme === 'light' ? 'Tema escuro' : 'Tema claro'}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsOpen(false)
              navigate('/meu-painel')
            }}
            className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-text-base hover:bg-primary/10 cursor-pointer"
          >
            <UserCog size={16} />
            Meu painel
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsOpen(false)
              navigate('/notificacoes')
            }}
            className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-text-base hover:bg-primary/10 cursor-pointer"
          >
            <Bell size={16} />
            Notificações
          </button>

          {showInstall && (
            <button
              type="button"
              role="menuitem"
              onClick={handleInstall}
              className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-text-base hover:bg-primary/10 cursor-pointer"
            >
              <Download size={16} />
              Instalar o app
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={handleOpenLogoutConfirm}
            className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-red-500 hover:bg-red-500/10 cursor-pointer"
          >
            <LogOut size={16} />
            Sair
          </button>
        </div>
      )}

      {showIosInstructions && (
        <Dialog
          title="Instalar o app"
          onClose={() => {
            setShowIosInstructions(false)
            triggerRef.current?.focus()
          }}
          actions={
            <button
              type="button"
              onClick={() => {
                setShowIosInstructions(false)
                triggerRef.current?.focus()
              }}
              className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-white hover:bg-primary-hover cursor-pointer"
            >
              Entendi
            </button>
          }
        >
          <p className="flex flex-wrap items-center gap-1.5">
            Toque em
            <Share size={18} aria-hidden="true" className="text-primary" />
            <strong>Compartilhar</strong> e depois em
            <SquarePlus size={18} aria-hidden="true" className="text-primary" />
            <strong>Adicionar à Tela de Início</strong>.
          </p>
        </Dialog>
      )}

      {/* Portal para o `body`: o `<nav>` tem `backdrop-blur` (backdrop-filter),
          que vira o containing block de descendentes `fixed` — sem o portal o
          `inset-0` ficaria preso aos 80 px do cabeçalho e o modal sairia cortado. */}
      {showLogoutConfirm &&
        createPortal(
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <div
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => closeLogoutConfirmToTrigger()}
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="logout-confirm-title"
              className="relative bg-surface w-full max-w-sm rounded-2xl p-8 shadow-2xl border border-border animate-in zoom-in duration-200"
            >
              <div className="flex flex-col items-center text-center gap-6">
                <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center">
                  <AlertCircle size={32} />
                </div>

                <div>
                  <h3 id="logout-confirm-title" className="text-xl font-bold text-text-base">
                    Deseja realmente sair?
                  </h3>
                  <p className="text-text-muted mt-2">
                    Você precisará fazer login novamente para acessar o portal.
                  </p>
                </div>

                <div className="flex flex-col w-full gap-3">
                  <button
                    type="button"
                    onClick={handleConfirmLogout}
                    className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-4 rounded-2xl transition-colors cursor-pointer"
                  >
                    Sim, encerrar sessão
                  </button>
                  <button
                    type="button"
                    ref={cancelLogoutRef}
                    onClick={closeLogoutConfirmToTrigger}
                    className="w-full bg-card hover:bg-border text-text-base font-bold py-4 rounded-2xl transition-colors border border-border cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
