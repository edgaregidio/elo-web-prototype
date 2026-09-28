import { useState } from 'react'
import { Link, matchPath, useLocation } from 'react-router-dom'
import { ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { usePermission } from '../../features/auth/hooks/use-permission'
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

function groupIsActive(group: NavGroup, pathname: string): boolean {
  return group.children.some((child) => isActivePath(child.to, pathname))
}

function activeGroupLabel(items: readonly NavEntry[], pathname: string): string | undefined {
  return items.find(
    (entry): entry is NavGroup => entry.kind === 'group' && groupIsActive(entry, pathname),
  )?.label
}

function SidebarNavLeaf({
  entry,
  pathname,
  isRetracted,
  indent,
  onNavigate,
}: {
  entry: NavLeaf
  pathname: string
  isRetracted: boolean
  indent?: boolean
  onNavigate: () => void
}) {
  const active = isActivePath(entry.to, pathname)
  const Icon = entry.icon

  return (
    <Link
      to={entry.to}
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
  pathname,
  isRetracted,
  open,
  onHeaderClick,
  onNavigate,
}: {
  entry: NavGroup
  pathname: string
  isRetracted: boolean
  open: boolean
  onHeaderClick: () => void
  onNavigate: () => void
}) {
  const Icon = entry.icon
  const active = groupIsActive(entry, pathname)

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
        {!isRetracted && (
          <ChevronDown
            size={16}
            className={`flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        )}
      </button>

      {!isRetracted && open && (
        <div className="flex flex-col gap-1">
          {entry.children.map((child) => (
            <SidebarNavLeaf
              key={child.to}
              entry={child}
              pathname={pathname}
              isRetracted={isRetracted}
              indent
              onNavigate={onNavigate}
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
  const { can } = usePermission()
  const items = visibleNav(can)

  const [openGroups, setOpenGroups] = useState<Set<string>>(() => {
    const label = activeGroupLabel(items, location.pathname)
    return label ? new Set([label]) : new Set()
  })

  // Keeps the group that owns the current route open as navigation happens,
  // without closing groups the user opened by hand. Adjusting state during
  // render (instead of an effect) avoids the extra post-commit render pass.
  const [syncedPathname, setSyncedPathname] = useState(location.pathname)
  if (location.pathname !== syncedPathname) {
    setSyncedPathname(location.pathname)
    const label = activeGroupLabel(items, location.pathname)
    if (label) {
      setOpenGroups((prev) => (prev.has(label) ? prev : new Set(prev).add(label)))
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
                pathname={location.pathname}
                isRetracted={isRetracted}
                onNavigate={handleNavigate}
              />
            ) : (
              <SidebarNavGroup
                key={entry.label}
                entry={entry}
                pathname={location.pathname}
                isRetracted={isRetracted}
                open={openGroups.has(entry.label)}
                onHeaderClick={() => handleGroupHeaderClick(entry.label)}
                onNavigate={handleNavigate}
              />
            ),
          )}
        </nav>
      </aside>
    </>
  )
}
