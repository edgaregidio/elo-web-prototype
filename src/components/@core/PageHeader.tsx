import type { ReactNode, Ref } from 'react'
import { Link } from 'react-router-dom'

export interface Crumb {
  label: string
  /** Ignorado no último item: o item atual nunca vira link. */
  to?: string
}

export interface PageHeaderProps {
  breadcrumb: Crumb[]
  title: ReactNode
  subtitle?: ReactNode
  badges?: ReactNode
  primaryAction?: ReactNode
  secondaryActions?: ReactNode
  /** Foco programático (ex.: PP-100, pós-reclassificação em BeneficiaryList). */
  titleRef?: Ref<HTMLHeadingElement>
}

/**
 * Cabeçalho de página: trilha de navegação, título `<h1>`, selos e ações.
 * Substitui os `<h1>` soltos que cada página tinha (PP-98).
 */
export function PageHeader({
  breadcrumb,
  title,
  subtitle,
  badges,
  primaryAction,
  secondaryActions,
  titleRef,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="Trilha">
        <ol className="flex flex-wrap items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-text-muted">
          {breadcrumb.map((crumb, index) => {
            const isLast = index === breadcrumb.length - 1
            return (
              <li key={`${crumb.label}-${index}`} className="flex items-center gap-1.5">
                {index > 0 && (
                  <span aria-hidden="true" className="text-text-muted/50">
                    ›
                  </span>
                )}
                {isLast ? (
                  <span aria-current="page" className="text-text-base">
                    {crumb.label}
                  </span>
                ) : crumb.to ? (
                  <Link to={crumb.to} className="hover:text-primary transition-colors">
                    {crumb.label}
                  </Link>
                ) : (
                  <span>{crumb.label}</span>
                )}
              </li>
            )
          })}
        </ol>
      </nav>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1
              ref={titleRef}
              tabIndex={titleRef ? -1 : undefined}
              className="text-3xl md:text-4xl font-black tracking-tighter text-text-base outline-none"
            >
              {title}
            </h1>
            {badges}
          </div>
          {subtitle && (
            <p className="text-sm md:text-base text-text-muted font-medium mt-1">{subtitle}</p>
          )}
        </div>

        {(primaryAction || secondaryActions) && (
          <div className="flex items-center gap-3 shrink-0">
            {secondaryActions}
            {primaryAction}
          </div>
        )}
      </div>
    </div>
  )
}
