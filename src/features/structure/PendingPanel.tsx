import { HelpCircle } from 'lucide-react'
import type { Company } from '../companies/types/company.types'
import type { StructurePendingItem } from './types/structure.types'

const CITY_LOOKUP_BLOCKED =
  'Ainda não existe uma rota que resolva o nome de um município pelo id — confirmar a sugestão fica bloqueado até essa rota existir.'

interface PendingPanelProps {
  items: StructurePendingItem[]
  companies: Company[]
  onJumpToCompany: (companyId: string) => void
}

/**
 * Fila de pendências (PP-107, escopo reduzido): `UNIT_WITHOUT_CITY` mostra a
 * sugestão de cidade mas o botão de confirmar fica sempre desabilitado — não
 * existe rota que devolva o id de um município pelo nome (bloqueio B2).
 * `UNIT_ACTIVE_UNKNOWN` não tem ação nenhuma: nenhuma rota escreve `active`
 * de uma sala hoje, Pagana incluso — só o link pra caixa, como o ticket
 * pede como alternativa quando a ação não existe.
 */
export function PendingPanel({ items, companies, onJumpToCompany }: PendingPanelProps) {
  const companyNameById = new Map(companies.map((company) => [company.id, company.name]))

  if (items.length === 0) {
    return <p className="text-sm text-text-muted">Nenhuma pendência.</p>
  }

  return (
    <ul className="space-y-3">
      {items.map((item, index) => (
        <li
          key={`${item.reason}:${item.subject.id}:${index}`}
          className="rounded-2xl border border-border bg-card p-4 shadow-2xs"
        >
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text-base">{item.subject.name}</p>
              <p className="text-xs text-text-muted mt-0.5">
                {companyNameById.get(item.subject.companyId) ?? 'Empresa não encontrada'}
              </p>
              {item.reason === 'UNIT_WITHOUT_CITY' && (
                <p className="text-xs text-text-muted mt-1">
                  Sala sem município resolvido
                  {item.subject.cityText && <> — sugestão do TSE: "{item.subject.cityText}"</>}.
                </p>
              )}
              {item.reason === 'UNIT_ACTIVE_UNKNOWN' && (
                <p className="text-xs text-text-muted mt-1">
                  Ninguém decidiu ainda se esta sala está ativa.
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {item.reason === 'UNIT_WITHOUT_CITY' && (
                <button
                  type="button"
                  disabled
                  title={CITY_LOOKUP_BLOCKED}
                  aria-label="Confirmar sugestão de cidade (indisponível)"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-page px-3 py-2 text-xs font-medium text-text-muted opacity-60 cursor-not-allowed"
                >
                  <HelpCircle size={14} /> Confirmar sugestão
                </button>
              )}
              <button
                type="button"
                onClick={() => onJumpToCompany(item.subject.companyId)}
                className="rounded-xl border border-border bg-page px-3 py-2 text-xs font-semibold text-primary hover:border-primary"
              >
                Ver na árvore
              </button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}
