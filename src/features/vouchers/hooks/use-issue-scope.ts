import { useQuery } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'
import type { ComboboxOption } from '../../../components/common/Combobox'
import { queryKeys } from '../../../lib/query/query-keys'
import type { Membership } from '../../auth/types/auth.types'
import type { Beneficiary } from '../../beneficiaries/types/beneficiary.types'
import {
  COMPANY_UNITS_PAGE_SIZE,
  listCompanies,
  listCompanyUnits,
} from '../../companies/api/companies-api'

export interface UseIssueScopeParams {
  beneficiary: Beneficiary | null
  memberships: Membership[] | undefined
  /** Só a Pagana emite voucher de CASAL pela web, e só ela pode emitir sem vínculo. */
  isPagana: boolean
  /** O modal está aberto: só então vale buscar empresas e unidades. */
  enabled: boolean
}

export interface IssueScopePayload {
  issuerCompanyId?: string
  salesUnitId?: string
}

export interface IssueScope {
  /**
   * De onde vêm as empresas: do vínculo (`memberships`) ou, para Pagana sem
   * vínculo nenhum, do catálogo inteiro (`GET /companies`).
   */
  source: 'memberships' | 'catalog'
  /** O select de empresa aparece e é obrigatório. */
  needsCompany: boolean
  companyOptions: ComboboxOption[]
  isLoadingCompanies: boolean
  /** `GET /companies` falhou: sem empresa não há como emitir, e o modal precisa dizer isso. */
  companiesError: boolean
  issuerCompanyId: string | null
  setIssuerCompanyId: (id: string | null) => void
  /**
   * O select "Sala de vendas" aparece e é obrigatório (só CASAL). Com uma
   * única sala ela vai no `payload` sem select — casal SEMPRE envia
   * `salesUnitId`.
   */
  needsUnit: boolean
  unitOptions: ComboboxOption[]
  salesUnitId: string | null
  setSalesUnitId: (id: string | null) => void
  isLoadingUnits: boolean
  unitsError: boolean
  /** Casal com empresa resolvida, consulta OK e ZERO salas ativas: não há como emitir por ela. */
  noActiveUnits: boolean
  /** Conta não-Pagana escolheu um casal: a web não emite; só a Pagana. */
  coupleBlocked: boolean
  /** Tudo que o formulário exige foi escolhido (e nada ainda está carregando). */
  isReady: boolean
  /** Só os campos que a API precisa: nunca `salesUnitId` para PJ, nunca o que ela deduz sozinha. */
  payload: IssueScopePayload
  reset: () => void
}

/**
 * Decide, a partir de quem emite e do tipo do beneficiário, o que o formulário
 * "Novo Voucher" precisa perguntar além de beneficiário e benefício.
 *
 * Regras (decisão do dono em 16/09):
 *
 * - Voucher de CASAL pela web: só conta `pagana: true`. Conta central
 *   não-Pagana só emite para PJ.
 * - Empresa: com um vínculo, deduzida; com vários, select "Empresa emissora"
 *   (`issuerCompanyId`); Pagana SEM vínculo, select "Empresa" com o catálogo
 *   inteiro (`GET /companies`) e `issuerCompanyId` sempre enviado.
 * - Sala (só CASAL, portanto só Pagana): `salesUnitId` vai SEMPRE. Com uma
 *   única sala efetiva ela é escolhida em silêncio, sem select; com mais de
 *   uma, select "Sala de vendas" obrigatório. Salas efetivas = as do
 *   vínculo; se o vínculo é a empresa inteira (`allUnits`) ou não há
 *   vínculo (catálogo), as ativas de `GET /companies/{id}/units?active=true`.
 *   A web não deixa a API deduzir porque, para principal `unrestricted`
 *   (Pagana), `effectiveUnits()` conta TODAS as unidades da empresa e
 *   ignora as do vínculo — uma Pagana presa a 1 sala de PAR (46 salas)
 *   levaria 422 `SALES_UNIT_REQUIRED` sem ter como escolher.
 * - PJ nunca leva `salesUnitId` (é 400).
 */
export function useIssueScope({
  beneficiary,
  memberships,
  isPagana,
  enabled,
}: UseIssueScopeParams): IssueScope {
  const [chosenCompanyId, setChosenCompanyId] = useState<string | null>(null)
  const [salesUnitId, setSalesUnitId] = useState<string | null>(null)

  const linked = useMemo(() => memberships ?? [], [memberships])
  const source: IssueScope['source'] = isPagana && linked.length === 0 ? 'catalog' : 'memberships'
  const isCouple = beneficiary?.kind === 'COUPLE'
  const coupleBlocked = !isPagana && isCouple

  // Pagana sem vínculo: a API não tem de onde deduzir nada, então a empresa
  // (e, para casal, a sala) vêm do catálogo inteiro e são sempre perguntadas.
  const companiesQuery = useQuery({
    queryKey: queryKeys.companies.list({ limit: COMPANY_UNITS_PAGE_SIZE }),
    queryFn: () => listCompanies({ limit: COMPANY_UNITS_PAGE_SIZE }),
    enabled: enabled && source === 'catalog' && beneficiary !== null,
    staleTime: 5 * 60_000,
  })

  const companyOptions = useMemo<ComboboxOption[]>(() => {
    if (source === 'catalog') {
      return (companiesQuery.data?.items ?? []).map((c) => ({
        value: c.id,
        label: c.name,
        hint: c.acronym ?? undefined,
      }))
    }
    return linked.map((m) => ({ value: m.company.id, label: m.company.name }))
  }, [source, companiesQuery.data, linked])

  const needsCompany = source === 'catalog' || linked.length > 1
  const resolvedCompanyId = needsCompany ? chosenCompanyId : (linked[0]?.company.id ?? null)
  const resolvedMembership = useMemo(
    () => linked.find((m) => m.company.id === resolvedCompanyId) ?? null,
    [linked, resolvedCompanyId],
  )

  // As salas vêm da API (e não do vínculo) quando não há vínculo (catálogo),
  // quando ele é a empresa inteira (`allUnits`) ou quando ele nomeia salas
  // mas `units` chega vazio — todas foram desativadas. Neste último caso a
  // API ainda deixa a Pagana carimbar qualquer unidade da empresa, então
  // buscar as ativas é o que evita um beco sem select e sem aviso.
  const unitsFromApi =
    source === 'catalog' ||
    resolvedMembership?.allUnits === true ||
    (resolvedMembership !== null && resolvedMembership.units.length === 0)
  const shouldFetchUnits =
    enabled && isCouple && !coupleBlocked && resolvedCompanyId !== null && unitsFromApi

  const unitsQuery = useQuery({
    queryKey: queryKeys.companies.units(resolvedCompanyId ?? '', {
      active: true,
      limit: COMPANY_UNITS_PAGE_SIZE,
    }),
    queryFn: () =>
      listCompanyUnits(resolvedCompanyId as string, {
        active: true,
        limit: COMPANY_UNITS_PAGE_SIZE,
      }),
    enabled: shouldFetchUnits,
    staleTime: 5 * 60_000,
  })

  const unitOptions = useMemo<ComboboxOption[]>(() => {
    if (!isCouple || coupleBlocked || resolvedCompanyId === null) return []
    if (!unitsFromApi && resolvedMembership) {
      return resolvedMembership.units.map((u) => ({ value: u.id, label: u.name }))
    }
    return (unitsQuery.data?.items ?? []).map((u) => ({
      value: u.id,
      label: u.name,
      hint: u.city?.name ?? u.cityText ?? undefined,
    }))
  }, [
    isCouple,
    coupleBlocked,
    resolvedCompanyId,
    unitsFromApi,
    resolvedMembership,
    unitsQuery.data,
  ])

  const isLoadingCompanies =
    source === 'catalog' && beneficiary !== null && companiesQuery.isPending
  const isLoadingUnits = shouldFetchUnits && unitsQuery.isPending
  const wantsUnit = isCouple && !coupleBlocked
  const noActiveUnits = shouldFetchUnits && unitsQuery.isSuccess && unitOptions.length === 0
  // Uma sala só: escolhida em silêncio. Mais de uma: pergunta.
  const needsUnit = wantsUnit && unitOptions.length > 1
  const effectiveSalesUnitId = !wantsUnit
    ? null
    : unitOptions.length === 1
      ? unitOptions[0].value
      : salesUnitId

  const setIssuerCompanyId = useCallback((id: string | null) => {
    setChosenCompanyId(id)
    // Sala pertence à empresa: trocar uma invalida a outra.
    setSalesUnitId(null)
  }, [])

  const reset = useCallback(() => {
    setChosenCompanyId(null)
    setSalesUnitId(null)
  }, [])

  const payload = useMemo<IssueScopePayload>(() => {
    const out: IssueScopePayload = {}
    if (needsCompany && chosenCompanyId) out.issuerCompanyId = chosenCompanyId
    if (effectiveSalesUnitId) out.salesUnitId = effectiveSalesUnitId
    return out
  }, [needsCompany, chosenCompanyId, effectiveSalesUnitId])

  const isReady =
    !coupleBlocked &&
    !isLoadingCompanies &&
    !isLoadingUnits &&
    (!needsCompany || chosenCompanyId !== null) &&
    (!wantsUnit || effectiveSalesUnitId !== null)

  return {
    source,
    needsCompany,
    companyOptions,
    isLoadingCompanies,
    companiesError: source === 'catalog' && companiesQuery.isError,
    issuerCompanyId: chosenCompanyId,
    setIssuerCompanyId,
    needsUnit,
    unitOptions,
    salesUnitId,
    setSalesUnitId,
    isLoadingUnits,
    unitsError: shouldFetchUnits && unitsQuery.isError,
    noActiveUnits,
    coupleBlocked,
    isReady,
    payload,
    reset,
  }
}
