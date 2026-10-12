import { useMemo, useState } from 'react'
import { Link, matchPath, useLocation } from 'react-router-dom'
import { ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { contextHref } from '../../features/context/context-href'
import { useWorkContext } from '../../features/context/use-work-context'
import { type NavEntry, type NavGroup, type NavLeaf, visibleNav } from './nav-items'

interface SidebarLeftProps {
  isOpen: boolean
  isRetracted: boolean
  toggleMobile: () => void
  toggleRetract: () => void
}

function isActivePath(to: string, pathname: string): boolean {
  return matchPath({ path: to, end: to === '/' }, pathname) !== null
}

/** `to` de cada folha → o href já com o contexto de trabalho (PP-98). */
type NavHrefs = ReadonlyMap<string, string>

/**
 * The single, most specific active leaf for the current path. Several leaves
 * can prefix-match the same pathname (e.g. "Parceiros" `/parceiros` and
 * "Benefícios" `/parceiros/beneficios` both match `/parceiros/beneficios`);
 * only the longest `to` wins, so exactly one leaf (if any) is ever active.
 */
function mostSpecificActiveTo(items: readonly NavEntry[], pathname: string): string | undefined {
  let best: string | undefined
  for (const entry of items) {
    const leaves = entry.kind === 'leaf' ? [entry] : entry.children
    for (const leaf of leaves) {
      if (isActivePath(leaf.to, pathname) && (!best || leaf.to.length > best.length)) {
        best = leaf.to
      }
    }
  }
  return best
}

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
}: {
  entry: NavLeaf
  activeTo: string | undefined
  isRetracted: boolean
  indent?: boolean
  onNavigate: () => void
  href: string
}) {
  const active = entry.to === activeTo
  const Icon = entry.icon

  return (
    <Link
      to={href}
      onClick={onNavigate}
      title={isRetracted ? entry.label : undefined}
      aria-current={active ? 'page' : undefined}
      className={`flex cursor-pointer items-center rounded-xl font-medium transition-all px-4 py-3
        ${isRetracted ? 'lg:justify-center' : 'gap-4'}
        ${indent ? 'pl-8' : ''}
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
      <span className={`whitespace-nowrap font-sans ${isRetracted ? 'lg:hidden' : 'block'}`}>
        {entry.label}
      </span>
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
}: {
  entry: NavGroup
  activeTo: string | undefined
  isRetracted: boolean
  open: boolean
  onHeaderClick: () => void
  onNavigate: () => void
  hrefs: NavHrefs
}) {
  const Icon = entry.icon
  const active = groupContainsLeaf(entry, activeTo)

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={onHeaderClick}
        aria-expanded={open}
        title={isRetracted ? entry.label : undefined}
        className={`flex w-full cursor-pointer items-center rounded-xl font-medium transition-all px-4 py-3
          ${isRetracted ? 'lg:justify-center' : 'justify-between gap-4'}
          ${active ? 'text-primary' : 'text-text-muted hover:bg-primary/10 hover:text-primary'}
        `}
      >
        <span className={`flex items-center ${isRetracted ? '' : 'gap-4'}`}>
          <span className="flex-shrink-0">
            <Icon size={20} />
          </span>
          <span className={`whitespace-nowrap font-sans ${isRetracted ? 'lg:hidden' : 'block'}`}>
            {entry.label}
          </span>
        </span>
        <ChevronDown
          size={16}
          className={`flex-shrink-0 transition-transform ${isRetracted ? 'lg:hidden' : ''} ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className={`flex flex-col gap-1 ${isRetracted ? 'lg:hidden' : ''}`}>
          {entry.children.map((child) => (
            <SidebarNavLeaf
              key={child.to}
              entry={child}
              activeTo={activeTo}
              isRetracted={isRetracted}
              indent
              onNavigate={onNavigate}
              href={hrefs.get(child.to) ?? child.to}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export function SidebarLeft({
  isOpen,
  isRetracted,
  toggleMobile,
  toggleRetract,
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

        <nav className="flex-1 flex flex-col gap-2" aria-label="Menu principal">
          {items.map((entry) =>
            entry.kind === 'leaf' ? (
              <SidebarNavLeaf
                key={entry.to}
                entry={entry}
                activeTo={activeTo}
                isRetracted={isRetracted}
                onNavigate={handleNavigate}
                href={hrefs.get(entry.to) ?? entry.to}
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
              />
            ),
          )}
        </nav>
      </aside>
    </>
  )
}
