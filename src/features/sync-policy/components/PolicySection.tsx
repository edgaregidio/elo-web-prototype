import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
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
      <input
        type="search"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value)
          setOffset(0)
        }}
        placeholder="Buscar empresa pelo nome, sigla ou CNPJ..."
        aria-label="Buscar empresa"
        className="w-full rounded-2xl border border-border bg-input px-4 py-2 text-sm font-semibold"
      />
      {companies.isPending && (
        <p className="text-sm font-bold text-text-muted">Carregando empresas...</p>
      )}
      {companies.isError && !page && (
        <p role="alert" className="text-sm font-bold text-red-500">
          {normalizeError(companies.error).message}
        </p>
      )}
      {page && page.items.length === 0 && (
        <p className="text-sm font-semibold text-text-muted">Nenhuma empresa encontrada.</p>
      )}
      <ul className="space-y-3">
        {page?.items.map((company) => (
          <li
            key={company.id}
            aria-label={`Empresa ${company.name}`}
            className="rounded-2xl border border-border bg-card p-4 space-y-3"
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
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-text-base">
          {company.name}
          {company.tseId && (
            <span className="ml-2 text-xs font-semibold text-text-muted">TSE {company.tseId}</span>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <CombinedEffectBadge effect={companyEffect(company, filter)} />
          {company.scopeEntry.included && !company.scopeEntry.wholeCompany && (
            <span className="text-xs font-semibold text-text-muted">
              Só as unidades com política própria
            </span>
          )}
        </div>
        {draftFilter && (
          <p className="text-xs font-semibold text-text-muted">
            Com o rascunho do filtro global, quando processado:{' '}
            <CombinedEffectBadge effect={companyEffect(company, draftFilter)} />
          </p>
        )}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onToggleUnits}
          aria-expanded={unitsOpen}
          className="rounded-xl border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-text-base hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
        >
          {unitsOpen ? 'Ocultar unidades' : 'Unidades'}
        </button>
        <button
          type="button"
          onClick={onEdit}
          aria-expanded={editing}
          className="rounded-xl border border-primary/70 bg-surface px-3.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5 hover:border-primary transition-colors cursor-pointer"
        >
          {canEdit ? 'Editar sincronização' : 'Ver política'}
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
    return <p className="text-xs font-bold text-text-muted">Carregando unidades...</p>
  }
  if (units.isError) {
    return (
      <p role="alert" className="text-xs font-bold text-red-500">
        {normalizeError(units.error).message}
      </p>
    )
  }
  if (units.data.items.length === 0) {
    return <p className="text-xs font-semibold text-text-muted">Nenhuma unidade.</p>
  }
  const truncated = units.data.total > units.data.items.length
  return (
    <>
      {truncated && (
        <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
          Mostrando {units.data.items.length} de {units.data.total} unidades.
        </p>
      )}
      <ul
        aria-label={`Unidades de ${company.name}`}
        className="space-y-2 border-l-2 border-border pl-4"
      >
        {units.data.items.map((unit: BusinessUnit) => {
          const isEditing = editing?.kind === 'unit' && editing.id === unit.id
          return (
            <li key={unit.id} aria-label={`Unidade ${unit.name}`} className="space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-text-base">
                    {unit.name}
                    {unit.tseId && (
                      <span className="ml-2 text-xs font-semibold text-text-muted">
                        TSE {unit.tseId}
                      </span>
                    )}
                  </p>
                  <CombinedEffectBadge effect={unitEffect(unit, company, filter)} />
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(isEditing ? null : { kind: 'unit', id: unit.id })}
                  aria-expanded={isEditing}
                  className="rounded-xl border border-primary/70 bg-surface px-3.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5 hover:border-primary transition-colors cursor-pointer"
                >
                  {canEdit ? 'Editar sincronização' : 'Ver política'}
                </button>
              </div>
              {isEditing && (
                <SyncPolicyEditor
                  target={{ kind: 'unit', unit, company }}
                  readOnly={!canEdit}
                  readOnlyReason={READ_ONLY_REASON}
                  now={now}
                  onClose={() => setEditing(null)}
                />
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
