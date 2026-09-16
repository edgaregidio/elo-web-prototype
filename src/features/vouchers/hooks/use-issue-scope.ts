import { useQuery } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'
import type { ComboboxOption } from '../../../components/common/Combobox'
import { queryKeys } from '../../../lib/query/query-keys'
import type { Membership } from '../../auth/types/auth.types'
import type { Beneficiary } from '../../beneficiaries/types/beneficiary.types'
import { COMPANY_UNITS_PAGE_SIZE, listCompanyUnits } from '../../companies/api/companies-api'

export interface UseIssueScopeParams {
  beneficiary: Beneficiary | null
  memberships: Membership[] | undefined
  /** O modal está aberto: só então vale buscar unidades. */
  enabled: boolean
}

export interface IssueScopePayload {
  issuerCompanyId?: string
  salesUnitId?: string
}

export interface IssueScope {
  /** Mais de uma empresa no vínculo: o select "Empresa emissora" aparece e é obrigatório. */
  needsCompany: boolean
  companyOptions: ComboboxOption[]
  issuerCompanyId: string | null
  setIssuerCompanyId: (id: string | null) => void
  /** Casal com mais de uma sala efetiva: o select "Sala de vendas" aparece e é obrigatório. */
  needsUnit: boolean
  unitOptions: ComboboxOption[]
  salesUnitId: string | null
  setSalesUnitId: (id: string | null) => void
  isLoadingUnits: boolean
  unitsError: boolean
  /** Tudo que o formulário exige foi escolhido (e nada ainda está carregando). */
  isReady: boolean
  /** Só os campos que a API precisa: nunca `salesUnitId` para PJ, nunca o que ela deduz sozinha. */
  payload: IssueScopePayload
  reset: () => void
}

/**
 * Decide, a partir do vínculo de quem emite, o que o formulário "Novo Voucher"
 * precisa perguntar além de beneficiário e benefício:
 *
 * - com vínculo em mais de uma empresa, qual carimbar em `issuerCompany`;
 * - para CASAL, com mais de uma sala efetiva na empresa resolvida, qual
 *   carimbar em `salesUnit`. Unidades efetivas = as do vínculo; se o vínculo
 *   é a empresa inteira (`allUnits`), as ativas de `GET /companies/{id}/units`.
 *
 * Com uma só de cada, não pergunta nada — a API deduz. Para PJ nunca há sala
 * (informá-la é 400).
 */
export function useIssueScope({
  beneficiary,
  memberships,
  enabled,
}: UseIssueScopeParams): IssueScope {
  const [chosenCompanyId, setChosenCompanyId] = useState<string | null>(null)
  const [salesUnitId, setSalesUnitId] = useState<string | null>(null)

  const companies = useMemo(() => memberships ?? [], [memberships])
  const needsCompany = companies.length > 1
  const companyOptions = useMemo<ComboboxOption[]>(
    () => companies.map((m) => ({ value: m.company.id, label: m.company.name })),
    [companies],
  )

  const resolvedCompanyId = needsCompany ? chosenCompanyId : (companies[0]?.company.id ?? null)
  const resolvedMembership = useMemo(
    () => companies.find((m) => m.company.id === resolvedCompanyId) ?? null,
    [companies, resolvedCompanyId],
  )

  const isCouple = beneficiary?.kind === 'COUPLE'
  const shouldFetchUnits =
    enabled && isCouple && resolvedMembership !== null && resolvedMembership.allUnits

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
    if (!isCouple || !resolvedMembership) return []
    if (!resolvedMembership.allUnits) {
      return resolvedMembership.units.map((u) => ({ value: u.id, label: u.name }))
    }
    return (unitsQuery.data?.items ?? []).map((u) => ({
      value: u.id,
      label: u.name,
      hint: u.city?.name ?? u.cityText ?? undefined,
    }))
  }, [isCouple, resolvedMembership, unitsQuery.data])

  const isLoadingUnits = shouldFetchUnits && unitsQuery.isPending
  const needsUnit = isCouple && unitOptions.length > 1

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
    if (needsUnit && salesUnitId) out.salesUnitId = salesUnitId
    return out
  }, [needsCompany, chosenCompanyId, needsUnit, salesUnitId])

  const isReady =
    !isLoadingUnits &&
    (!needsCompany || chosenCompanyId !== null) &&
    (!needsUnit || salesUnitId !== null)

  return {
    needsCompany,
    companyOptions,
    issuerCompanyId: chosenCompanyId,
    setIssuerCompanyId,
    needsUnit,
    unitOptions,
    salesUnitId,
    setSalesUnitId,
    isLoadingUnits,
    unitsError: shouldFetchUnits && unitsQuery.isError,
    isReady,
    payload,
    reset,
  }
}
