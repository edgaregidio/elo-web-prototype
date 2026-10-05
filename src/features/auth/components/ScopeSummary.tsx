import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react'
import { Building2, ChevronDown, Store } from 'lucide-react'
import { useMemo } from 'react'
import { useAuth } from '../context/use-auth'
import { describeScope } from '../scope/scope-summary'

const LINE_CLASS =
  'inline-flex max-w-full items-center gap-1 text-[11px] font-bold tracking-tight truncate'

/**
 * O alcance da sessão, numa linha, para o cabeçalho do usuário: qual empresa e
 * quais salas de vendas a conta enxerga. Com vínculo, a linha é um botão que
 * abre a lista empresa → salas. É a "visualização das salas habilitadas".
 */
export function ScopeSummary() {
  const { user } = useAuth()
  const scope = useMemo(() => (user ? describeScope(user) : null), [user])

  if (!scope || scope.kind === 'unknown') return null

  if (scope.kind === 'establishment') {
    return (
      <span className={`${LINE_CLASS} text-text-muted`} title={scope.label}>
        <Store size={12} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{scope.label}</span>
      </span>
    )
  }

  if (scope.kind === 'unrestricted' || scope.kind === 'none') {
    const tone = scope.kind === 'none' ? 'text-amber-600' : 'text-text-muted'
    return (
      <span className={`${LINE_CLASS} ${tone}`}>
        <Building2 size={12} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{scope.label}</span>
      </span>
    )
  }

  return (
    <Popover className="relative max-w-full">
      <PopoverButton
        className={`${LINE_CLASS} text-primary hover:underline cursor-pointer outline-none`}
        title="Ver empresas e salas habilitadas"
      >
        <Building2 size={12} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{scope.label}</span>
        <ChevronDown size={12} aria-hidden="true" className="shrink-0" />
      </PopoverButton>

      <PopoverPanel
        anchor="bottom end"
        role="dialog"
        aria-label="Escopo da conta"
        className="z-50 mt-2 w-72 max-h-80 overflow-y-auto rounded-2xl border border-border bg-card p-4 shadow-xl text-left"
      >
        <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted mb-3">
          Empresas e salas habilitadas
        </p>
        <ul className="space-y-3">
          {scope.companies.map((company, index) => (
            <li key={`${company.name}-${index}`}>
              <p className="text-sm font-bold text-text-base">{company.name}</p>
              {company.allUnits ? (
                <p className="text-xs font-medium text-text-muted">Empresa inteira</p>
              ) : (
                <ul className="mt-1 space-y-0.5">
                  {company.units.map((unit) => (
                    <li key={unit} className="text-xs font-medium text-text-muted pl-3">
                      {unit}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </PopoverPanel>
    </Popover>
  )
}
