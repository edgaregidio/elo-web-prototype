import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bell, ChevronDown, ChevronLeft, ChevronRight, Moon, Sun, X } from 'lucide-react'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { requirementForPath } from '../../features/auth/permissions/route-permissions'
import { contextHref } from '../../features/context/context-href'
import { ContextBar } from '../../features/context/ContextBar'
import { useWorkContext } from '../../features/context/use-work-context'
import { listExceptions } from '../../features/exceptions/api/exceptions-api'
import { useUnreadCount } from '../../features/notifications/hooks/use-unread-count'
import { badgeText } from '../../features/notifications/unread-label'
import { queryKeys } from '../../lib/query/query-keys'
import { type NavEntry, type NavGroup, type NavLeaf, visibleNav } from './nav-items'
import { mostSpecificActiveTo } from './nav-active'

interface SidebarLeftProps {
  isOpen: boolean
  isRetracted: boolean
  toggleMobile: () => void
  toggleRetract: () => void
  theme?: string
  toggleTheme?: () => void
}

/** `to` de cada folha → o href já com o contexto de trabalho (PP-98). */
type NavHrefs = ReadonlyMap<string, string>
/** `to` de cada folha → contador do badge (PP-108), quando há um. */
type NavBadges = ReadonlyMap<string, number>

function groupContainsLeaf(group: NavGroup, activeTo: string | undefined): boolean {
  return activeTo !== undefined && group.children.some((child) => child.to === activeTo)
}

function activeGroupLabel(
  items: readonly NavEntry[],
  activeTo: string | undefined,
): string | undefined {
  return items.find(
    (entry): entry is NavGroup => entry.kind === 'group' && groupContainsLeaf(entry, activeTo),
  )?.label
}

function SidebarNavLeaf({
  entry,
  activeTo,
  isRetracted,
  indent,
  onNavigate,
  href,
  badge,
}: {
  entry: NavLeaf
  activeTo: string | undefined
  isRetracted: boolean
  indent?: boolean
  onNavigate: () => void
  href: string
  badge?: number
}) {
  const active = entry.to === activeTo
  const Icon = entry.icon

  return (
    <Link
      to={href}
      onClick={onNavigate}
      title={isRetracted ? entry.label : undefined}
      aria-current={active ? 'page' : undefined}
      className={`flex cursor-pointer items-center rounded-xl text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card
        ${indent ? 'px-2.5 py-1.5' : 'px-3 py-2'}
        ${isRetracted ? 'lg:justify-center' : 'gap-2.5'}
        ${
          active
            ? 'bg-primary font-semibold text-white'
            : 'font-medium text-text-muted hover:bg-primary/10 hover:text-primary'
        }
      `}
    >
      <span className="flex-shrink-0">
        <Icon size={indent ? 15 : 17} />
      </span>
      <span className={`truncate font-sans ${isRetracted ? 'lg:hidden' : 'block'}`}>
        {entry.label}
      </span>
      {Boolean(badge) && (
        <span
          className={`ml-auto min-w-[18px] rounded-full bg-red-500 px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none text-white ${
            isRetracted ? 'lg:hidden' : ''
          }`}
        >
          {badge}
        </span>
      )}
    </Link>
  )
}

function SidebarNavGroup({
  entry,
  activeTo,
  isRetracted,
  open,
  onHeaderClick,
  onNavigate,
  hrefs,
  badges,
}: {
  entry: NavGroup
  activeTo: string | undefined
  isRetracted: boolean
  open: boolean
  onHeaderClick: () => void
  onNavigate: () => void
  hrefs: NavHrefs
  badges: NavBadges
}) {
  const Icon = entry.icon
  const active = groupContainsLeaf(entry, activeTo)
  // Com o grupo fechado (ou a barra recolhida, que esconde os filhos) o
  // contador dos filhos sobe para o cabeçalho: o sinal de "há fila" não pode
  // depender de abrir o grupo (PP-108).
  const childrenBadge = entry.children.reduce((sum, child) => sum + (badges.get(child.to) ?? 0), 0)
  const showHeaderBadge = childrenBadge > 0 && (!open || isRetracted)

  return (
    <div className="flex flex-col gap-0.5">
      <button
        type="button"
        onClick={onHeaderClick}
        aria-expanded={open}
        title={isRetracted ? entry.label : undefined}
        className={`relative flex w-full cursor-pointer items-center rounded-xl px-3 py-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card
          ${isRetracted ? 'lg:justify-center' : 'justify-between gap-2.5'}
          ${active && open ? 'bg-primary/10 font-semibold text-primary' : 'font-medium text-text-muted hover:bg-primary/10 hover:text-primary'}
        `}
      >
        <span className={`flex min-w-0 items-center ${isRetracted ? '' : 'gap-2.5'}`}>
          <span className="flex-shrink-0">
            <Icon size={17} />
          </span>
          <span className={`truncate font-sans ${isRetracted ? 'lg:hidden' : 'block'}`}>
            {entry.label}
          </span>
        </span>
        {showHeaderBadge && (
          <span
            data-slot="group-badge"
            className={`min-w-[18px] rounded-full bg-red-500 px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none text-white ${
              isRetracted ? 'lg:absolute lg:right-1 lg:top-1' : 'ml-auto'
            } ${open ? 'hidden lg:inline' : ''}`}
          >
            {childrenBadge}
          </span>
        )}
        <ChevronDown
          size={15}
          className={`flex-shrink-0 transition-transform ${isRetracted ? 'lg:hidden' : ''} ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          className={`ml-4 mt-0.5 flex flex-col gap-0.5 border-l border-border pl-2.5 ${isRetracted ? 'lg:hidden' : ''}`}
        >
          {entry.children.map((child) => (
            <SidebarNavLeaf
              key={child.to}
              entry={child}
              activeTo={activeTo}
              isRetracted={isRetracted}
              indent
              onNavigate={onNavigate}
              href={hrefs.get(child.to) ?? child.to}
              badge={badges.get(child.to)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function SidebarCompactFooter({
  theme,
  toggleTheme,
  isRetracted,
  onNavigate,
}: {
  theme: string
  toggleTheme: () => void
  isRetracted: boolean
  onNavigate: () => void
}) {
  const unreadQuery = useUnreadCount()
  const unreadCount = unreadQuery.data ?? 0
  const isDark = theme === 'dark'

  return (
    <div
      className={`xl:hidden mt-3 border-t border-border pt-3 flex flex-col gap-1.5 ${
        isRetracted ? 'lg:hidden' : ''
      }`}
    >
      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Alternar tema"
        aria-pressed={isDark}
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-text-muted transition-colors hover:bg-primary/10 hover:text-primary"
      >
        <span className="flex-shrink-0">
          {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
        </span>
        <span className="truncate font-sans">{isDark ? 'Tema claro' : 'Tema escuro'}</span>
      </button>

      <Link
        to="/notificacoes"
        onClick={onNavigate}
        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-text-muted transition-colors hover:bg-primary/10 hover:text-primary"
      >
        <span className="flex-shrink-0">
          <Bell size={17} aria-hidden="true" />
        </span>
        <span className="truncate font-sans">Notificações</span>
        {unreadCount > 0 && (
          <span className="ml-auto min-w-[18px] rounded-full bg-primary px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none text-white">
            {badgeText(unreadCount)}
          </span>
        )}
      </Link>

      <div className="mt-2 border-t border-border/60 pt-3">
        <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
          Filtros de contexto
        </p>
        <ContextBar layout="stacked" />
      </div>
    </div>
  )
}

export function SidebarLeft({
  isOpen,
  isRetracted,
  toggleMobile,
  toggleRetract,
  theme,
  toggleTheme,
}: SidebarLeftProps) {
  const location = useLocation()
  // O contexto já validado pelo provider, nunca a query crua: um `?empresa`
  // recusado (ou ainda não validado) não pode ir adiante nos links. Só os
  // quatro campos que os links usam entram no cálculo dos hrefs (review do
  // #86): salas carregando, catálogo, `supports`... não refazem os links.
  const { companyId, companyExplicit, period, unitIds } = useWorkContext()
  const { can, isCentral } = usePermission()
  const items: NavEntry[] = useMemo(() => visibleNav(can, isCentral), [can, isCentral])
  const hrefs = useMemo<NavHrefs>(() => {
    const linkContext = { companyId, companyExplicit, period, unitIds }
    const map = new Map<string, string>()
    for (const entry of items) {
      const leaves = entry.kind === 'leaf' ? [entry] : entry.children
      for (const leaf of leaves) map.set(leaf.to, contextHref(leaf.to, linkContext, can))
    }
    return map
  }, [items, companyId, companyExplicit, period, unitIds, can])
  // Contador de abertas no item do menu (PP-108). A mesma flag que decide se
  // o item aparece decide se a contagem é buscada — sem isso, a consulta
  // bateria 403 pra quem não tem nenhuma das duas permissões de exceção.
  const exceptionsRequirement = requirementForPath('/excecoes')
  const canSeeExceptions = exceptionsRequirement ? can(exceptionsRequirement) : false
  const openExceptionsQuery = useQuery({
    queryKey: queryKeys.exceptions.list({ status: 'OPEN', limit: 1 }),
    queryFn: () => listExceptions({ status: 'OPEN', limit: 1 }),
    enabled: canSeeExceptions,
    staleTime: 60_000,
  })
  const badges = useMemo<NavBadges>(() => {
    const map = new Map<string, number>()
    const openExceptionsCount = openExceptionsQuery.data?.total ?? 0
    if (openExceptionsCount > 0) map.set('/excecoes', openExceptionsCount)
    return map
  }, [openExceptionsQuery.data?.total])
  const activeTo = mostSpecificActiveTo(items, location.pathname)
  const activeLabel = activeGroupLabel(items, activeTo)

  const [openGroups, setOpenGroups] = useState<Set<string>>(() =>
    activeLabel ? new Set([activeLabel]) : new Set(),
  )

  // Keeps the group that owns the current route open as navigation happens,
  // without closing groups the user opened by hand. Adjusting state during
  // render (instead of an effect) avoids the extra post-commit render pass.
  //
  // Synced on `activeLabel`, não em `location.pathname`: num F5 (ou em
  // qualquer deep link) a sidebar monta com o catálogo de permissões ainda
  // carregando (`can` só diz `false`), `items` só tem "Início" e nenhum
  // grupo é dono da rota — `activeLabel` nasce `undefined`. Quando o
  // catálogo chega, `items` muda e `activeLabel` passa a apontar o grupo
  // certo SEM o `pathname` mudar; sincronizar por ele é o que pega essa
  // transição.
  const [syncedLabel, setSyncedLabel] = useState(activeLabel)
  if (activeLabel !== syncedLabel) {
    setSyncedLabel(activeLabel)
    if (activeLabel) {
      setOpenGroups((prev) => (prev.has(activeLabel) ? prev : new Set(prev).add(activeLabel)))
    }
  }

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }

  const handleGroupHeaderClick = (label: string) => {
    if (isRetracted) {
      toggleRetract()
      setOpenGroups((prev) => new Set(prev).add(label))
      return
    }
    toggleGroup(label)
  }

  const handleNavigate = () => {
    if (isOpen) toggleMobile()
  }

  return (
    <>
      {isOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={toggleMobile} />
      )}

      <aside
        className={`
        fixed lg:static inset-y-0 left-0 z-50 bg-card border-r border-border py-5 px-3 flex flex-col transition-all duration-300
        ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        ${isRetracted ? 'lg:w-[72px]' : 'lg:w-64'}
        w-64
      `}
      >
        <button
          type="button"
          onClick={toggleRetract}
          aria-label={isRetracted ? 'Expandir menu' : 'Recolher menu'}
          aria-expanded={!isRetracted}
          className={`
            hidden lg:flex absolute -right-3 top-6 w-6 h-6 bg-primary text-white rounded-full items-center justify-center border-2 border-page z-50
            hover:scale-110 transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card
          `}
        >
          {isRetracted ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>

        <div
          className={`flex items-center gap-2.5 mb-6 px-2 ${isRetracted ? 'lg:justify-center lg:px-0' : 'justify-between'}`}
        >
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-8 h-8 flex-shrink-0 flex items-center justify-center overflow-hidden">
              <img
                src="/logo-vouncher.svg"
                className="w-full h-full object-contain dark:hidden"
                alt="Elo GAV"
              />
              <img
                src="/icon-voucher-white.svg"
                className="w-full h-full object-contain hidden dark:block"
                alt=""
                aria-hidden="true"
              />
            </div>
            <span
              className={`font-bold text-base tracking-tight text-text-base whitespace-nowrap ${isRetracted ? 'lg:hidden' : 'block'}`}
            >
              Elo GAV
            </span>
          </div>
          <button
            type="button"
            onClick={toggleMobile}
            aria-label="Fechar menu"
            className="lg:hidden rounded-lg p-1 text-text-muted hover:text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <nav
          className="-mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden px-1 py-1"
          aria-label="Menu principal"
        >
          {items.map((entry) =>
            entry.kind === 'leaf' ? (
              <SidebarNavLeaf
                key={entry.to}
                entry={entry}
                activeTo={activeTo}
                isRetracted={isRetracted}
                onNavigate={handleNavigate}
                href={hrefs.get(entry.to) ?? entry.to}
                badge={badges.get(entry.to)}
              />
            ) : (
              <SidebarNavGroup
                key={entry.label}
                entry={entry}
                activeTo={activeTo}
                isRetracted={isRetracted}
                open={openGroups.has(entry.label)}
                onHeaderClick={() => handleGroupHeaderClick(entry.label)}
                onNavigate={handleNavigate}
                hrefs={hrefs}
                badges={badges}
              />
            ),
          )}

          {theme !== undefined && toggleTheme !== undefined && (
            <SidebarCompactFooter
              theme={theme}
              toggleTheme={toggleTheme}
              isRetracted={isRetracted}
              onNavigate={handleNavigate}
            />
          )}
        </nav>
      </aside>
    </>
  )
}
