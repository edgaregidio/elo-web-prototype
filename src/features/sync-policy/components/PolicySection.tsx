import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react'
import {
  listCompanies,
  listCompanyUnits,
  COMPANY_UNITS_PAGE_SIZE,
} from '../../companies/api/companies-api'
import type { BusinessUnit, Company } from '../../companies/types/company.types'
import type { SyncFilterDocument } from '../../sync-config/types/sync-config.types'
import { useDebouncedValue } from '../../../hooks/use-debounced-value'
import { useNow } from '../../../hooks/use-now'
import { normalizeError } from '../../../lib/errors/normalizeError'
import { queryKeys } from '../../../lib/query/query-keys'
import { companyEffect, unitEffect } from '../sync-effect'
import { CombinedEffectBadge } from './CombinedEffectBadge'
import { SyncPolicyEditor } from './SyncPolicyEditor'

const PAGE_SIZE = 20

interface SectionProps {
  /** `canConfigureCompanySync`: edita. Sem ela, só leitura. */
  canEdit: boolean
  /** O filtro global EM VIGOR, quando quem vê pode lê-lo; `null` = desconhecido. */
  filter: SyncFilterDocument | null
  /** O rascunho SALVO do filtro, quando difere do em vigor (só para quem o vê). */
  draftFilter: SyncFilterDocument | null
}

type Editing = { kind: 'company'; id: string } | { kind: 'unit'; id: string } | null

const READ_ONLY_REASON = 'editar a política requer a permissão canConfigureCompanySync'

/**
 * A política por empresa e unidade, com o EFEITO COMBINADO do filtro global
 * em cada linha (PP-345, R3.3–R3.7). Empresas paginadas; unidades sob demanda.
 * Sem estado de rota: reaproveitável na árvore `/estrutura` (PP-107).
 */
export function PolicySection({ canEdit, filter, draftFilter }: SectionProps) {
  // O "hoje" do seletor de data (o máximo dele), relido a cada minuto.
  const now = new Date(useNow(60_000))
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [editing, setEditing] = useState<Editing>(null)
  const [openUnits, setOpenUnits] = useState<string | null>(null)
  const term = useDebouncedValue(search.trim())
  const params = { search: term || undefined, limit: PAGE_SIZE, offset }

  const companies = useQuery({
    queryKey: queryKeys.companies.list(params),
    queryFn: () => listCompanies(params),
    placeholderData: keepPreviousData,
  })

  const page = companies.data
  return (
    <div className="space-y-4">
      <div className="relative">
        <Search
          size={15}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted"
        />
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setOffset(0)
          }}
          placeholder="Buscar empresa pelo nome, sigla ou CNPJ..."
          aria-label="Buscar empresa"
          className="h-10 w-full rounded-xl border border-border bg-input pl-9 pr-4 text-sm font-normal text-text-base placeholder:text-text-muted focus:border-primary focus:outline-none"
        />
      </div>
      {companies.isPending && (
        <p className="text-sm font-medium text-text-muted">Carregando empresas...</p>
      )}
      {companies.isError && !page && (
        <p role="alert" className="text-sm font-semibold text-red-500">
          {normalizeError(companies.error).message}
        </p>
      )}
      {page && page.items.length === 0 && (
        <p className="text-sm font-medium text-text-muted">Nenhuma empresa encontrada.</p>
      )}
      <ul className="space-y-3">
        {page?.items.map((company) => (
          <li
            key={company.id}
            aria-label={`Empresa ${company.name}`}
            className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3 min-w-0"
          >
            <CompanyRow
              company={company}
              filter={filter}
              draftFilter={draftFilter}
              canEdit={canEdit}
              editing={editing?.kind === 'company' && editing.id === company.id}
              onEdit={() =>
                setEditing(
                  editing?.kind === 'company' && editing.id === company.id
                    ? null
                    : { kind: 'company', id: company.id },
                )
              }
              unitsOpen={openUnits === company.id}
              onToggleUnits={() => setOpenUnits(openUnits === company.id ? null : company.id)}
            />
            {editing?.kind === 'company' && editing.id === company.id && (
              <SyncPolicyEditor
                target={{ kind: 'company', company }}
                readOnly={!canEdit}
                readOnlyReason={READ_ONLY_REASON}
                now={now}
                onClose={() => setEditing(null)}
              />
            )}
            {openUnits === company.id && (
              <UnitList
                company={company}
                filter={filter}
                canEdit={canEdit}
                editing={editing}
                setEditing={setEditing}
                now={now}
              />
            )}
          </li>
        ))}
      </ul>
      {page && page.total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm font-semibold">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            className="cursor-pointer disabled:opacity-45"
          >
            Anteriores
          </button>
          <span className="text-text-muted">
            {offset + 1}–{Math.min(offset + PAGE_SIZE, page.total)} de {page.total}
          </span>
          <button
            type="button"
            disabled={offset + PAGE_SIZE >= page.total}
            onClick={() => setOffset(offset + PAGE_SIZE)}
            className="cursor-pointer disabled:opacity-45"
          >
            Próximas
          </button>
        </div>
      )}
    </div>
  )
}

function CompanyRow({
  company,
  filter,
  draftFilter,
  canEdit,
  editing,
  onEdit,
  unitsOpen,
  onToggleUnits,
}: {
  company: Company
  filter: SyncFilterDocument | null
  draftFilter: SyncFilterDocument | null
  canEdit: boolean
  editing: boolean
  onEdit: () => void
  unitsOpen: boolean
  onToggleUnits: () => void
}) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-text-base">{company.name}</p>
          {company.tseId && (
            <span className="rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-text-muted">
              TSE {company.tseId}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CombinedEffectBadge effect={companyEffect(company, filter)} />
          {company.scopeEntry.included && !company.scopeEntry.wholeCompany && (
            <span className="text-xs font-medium text-text-muted">
              Só as unidades com política própria
            </span>
          )}
        </div>
        {draftFilter && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-text-muted">
            <span>Com o rascunho do filtro global, quando processado:</span>
            <CombinedEffectBadge effect={companyEffect(company, draftFilter)} />
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center shrink-0">
        <button
          type="button"
          onClick={onToggleUnits}
          aria-expanded={unitsOpen}
          className={`inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors sm:w-auto sm:py-1.5 ${
            unitsOpen
              ? 'border-primary/35 bg-primary/10 text-primary dark:border-purple-400/45 dark:bg-primary/25 dark:text-purple-100'
              : 'border-border bg-surface text-text-base hover:border-primary/40 hover:text-primary dark:hover:border-purple-400/40 dark:hover:text-purple-200'
          }`}
        >
          <span>{unitsOpen ? 'Ocultar unidades' : 'Unidades'}</span>
          <ChevronDown
            size={14}
            className={`transition-transform duration-150 ${unitsOpen ? 'rotate-180' : ''}`}
          />
        </button>
        <button
          type="button"
          onClick={onEdit}
          aria-expanded={editing}
          className={`inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors sm:w-auto sm:py-1.5 ${
            editing
              ? 'border-primary bg-primary text-white'
              : 'border-primary/35 bg-primary/10 text-primary hover:bg-primary hover:text-white dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:hover:border-primary dark:hover:bg-primary dark:hover:text-white'
          }`}
        >
          <SlidersHorizontal size={13} />
          <span>{canEdit ? 'Editar sincronização' : 'Ver política'}</span>
        </button>
      </div>
    </div>
  )
}

function UnitList({
  company,
  filter,
  canEdit,
  editing,
  setEditing,
  now,
}: {
  company: Company
  filter: SyncFilterDocument | null
  canEdit: boolean
  editing: Editing
  setEditing: (editing: Editing) => void
  now: Date
}) {
  const params = { limit: COMPANY_UNITS_PAGE_SIZE }
  const units = useQuery({
    queryKey: queryKeys.companies.units(company.id, params),
    queryFn: () => listCompanyUnits(company.id, params),
  })
  if (units.isPending) {
    return <p className="text-xs font-medium text-text-muted">Carregando unidades...</p>
  }
  if (units.isError) {
    return (
      <p role="alert" className="text-xs font-semibold text-red-500">
        {normalizeError(units.error).message}
      </p>
    )
  }
  if (units.data.items.length === 0) {
    return <p className="text-xs font-medium text-text-muted">Nenhuma unidade.</p>
  }
  const truncated = units.data.total > units.data.items.length
  return (
    <div className="space-y-2 pt-1">
      {truncated && (
        <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
          Mostrando {units.data.items.length} de {units.data.total} unidades.
        </p>
      )}
      <ul
        aria-label={`Unidades de ${company.name}`}
        className="overflow-hidden rounded-xl border border-border bg-surface divide-y divide-border/60"
      >
        {units.data.items.map((unit: BusinessUnit) => {
          const isEditing = editing?.kind === 'unit' && editing.id === unit.id
          return (
            <li key={unit.id} aria-label={`Unidade ${unit.name}`}>
              <div className="flex flex-col gap-2.5 px-4 py-3 transition-colors hover:bg-card/30 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[13px] font-semibold text-text-base">{unit.name}</p>
                    {unit.tseId && (
                      <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium text-text-muted">
                        TSE {unit.tseId}
                      </span>
                    )}
                  </div>
                  <CombinedEffectBadge effect={unitEffect(unit, company, filter)} />
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(isEditing ? null : { kind: 'unit', id: unit.id })}
                  aria-expanded={isEditing}
                  className={`inline-flex w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors sm:w-auto ${
                    isEditing
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-card text-text-base hover:border-primary/40 hover:text-primary dark:hover:border-purple-400/45 dark:hover:text-purple-200'
                  }`}
                >
                  <SlidersHorizontal size={12} />
                  <span>{canEdit ? 'Editar sincronização' : 'Ver política'}</span>
                </button>
              </div>
              {isEditing && (
                <div className="border-t border-border bg-card/40 px-4 py-4">
                  <SyncPolicyEditor
                    target={{ kind: 'unit', unit, company }}
                    readOnly={!canEdit}
                    readOnlyReason={READ_ONLY_REASON}
                    now={now}
                    embedded
                    onClose={() => setEditing(null)}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
