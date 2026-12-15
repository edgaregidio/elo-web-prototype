import type { ReactNode } from 'react'
import type { PermissionGroup } from '../../auth/permissions/permission-catalog'

interface PermissionGroupsProps {
  groups: readonly PermissionGroup[]
  /** O conteúdo de um grupo (a lista, a grade de caixas…). */
  children: (group: PermissionGroup) => ReactNode
  className?: string
}

/**
 * As permissões em grupos, na ordem que a API dá às categorias, cada um com o
 * seu cabeçalho (PP-473 AC1); "Outras" vem por último. Sem categorias (a rota
 * falhou ou ainda carrega) chega um grupo único sem rótulo e nenhum cabeçalho
 * é desenhado — a lista continua lá.
 */
export function PermissionGroups({
  groups,
  children,
  className = 'space-y-4',
}: PermissionGroupsProps) {
  return (
    <div className={className}>
      {groups.map((group) =>
        group.label === null ? (
          <div key={group.key}>{children(group)}</div>
        ) : (
          <section key={group.key} aria-label={group.label} data-testid="permission-group">
            <h4
              className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
              title={group.description}
            >
              {group.label}
            </h4>
            {children(group)}
          </section>
        ),
      )}
    </div>
  )
}
