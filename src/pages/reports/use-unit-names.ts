import { useQueries } from '@tanstack/react-query'
import { usePermission } from '../../features/auth/hooks/use-permission'
import {
  COMPANY_UNITS_PAGE_SIZE,
  listCompanyUnits,
} from '../../features/companies/api/companies-api'
import { unitsComeFromApi } from '../../features/companies/lib/units-from-api'
import { useWorkContext } from '../../features/context/use-work-context'
import { queryKeys } from '../../lib/query/query-keys'

/**
 * id → nome das salas de TODAS as empresas do contexto — `/reports/usage`
 * agrupado por sala não aceita empresa e devolve salas do acesso inteiro, não
 * só as da empresa escolhida. Mesma regra do contexto de trabalho
 * (`unitsComeFromApi`): salas da API quando o vínculo é a empresa inteira (ou
 * não há vínculo); senão, as nomeadas no próprio vínculo — sem chamada nova.
 */
export function useUnitNames(enabled: boolean): Map<string, string> {
  const { user } = usePermission()
  const { companies, units, mode } = useWorkContext()
  const memberships = user?.memberships ?? []
  const fromApi = companies.filter((company) =>
    unitsComeFromApi(
      mode === 'all-allowed',
      memberships.find((m) => m.company.id === company.id) ?? null,
    ),
  )
  const params = { limit: COMPANY_UNITS_PAGE_SIZE }
  const results = useQueries({
    queries: fromApi.map((company) => ({
      queryKey: queryKeys.companies.units(company.id, params),
      queryFn: () => listCompanyUnits(company.id, params),
      enabled,
      staleTime: 5 * 60_000,
    })),
  })
  const names = new Map<string, string>()
  for (const m of memberships) for (const u of m.units) names.set(u.id, u.name)
  for (const r of results) for (const u of r.data?.items ?? []) names.set(u.id, u.name)
  for (const u of units) names.set(u.id, u.name)
  return names
}
