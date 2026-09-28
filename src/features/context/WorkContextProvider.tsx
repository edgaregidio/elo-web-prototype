import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { notify } from '../../components/@core/CustomToast'
import { queryKeys } from '../../lib/query/query-keys'
import { useAuth } from '../auth/context/use-auth'
import type { Membership } from '../auth/types/auth.types'
import {
  COMPANY_UNITS_PAGE_SIZE,
  listCompanies,
  listCompanyUnits,
} from '../companies/api/companies-api'
import { contextSupportFor } from './context-support'
import { WorkContextContext } from './use-work-context'
import type { CompanyContextMode, WorkContext, WorkContextOption } from './use-work-context'
import { readStoredCompany, writeStoredCompany } from './work-context-storage'

const COMPANY_PARAM = 'empresa'
const UNIT_PARAM = 'sala'
const PERIOD_PARAM = 'periodo'
const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/
const ALL_COMPANIES_LABEL = 'Todas as empresas'

/**
 * Consultas que não dependem da empresa e sobrevivem à troca: a sessão, a
 * saúde da API e o catálogo de permissões (PP-51).
 */
const COMPANY_INDEPENDENT_ROOTS: readonly string[] = [
  'auth',
  queryKeys.health.all[0],
  queryKeys.permissions.all[0],
]

const NO_MEMBERSHIPS: Membership[] = []

function modeFor(
  establishmentId: string | null | undefined,
  pagana: boolean,
  memberships: Membership[],
): CompanyContextMode {
  if (establishmentId) return 'establishment'
  if (memberships.length > 1) return 'choice'
  if (memberships.length === 0 && pagana) return 'all-allowed'
  // 1 vínculo — ou nenhum e não Pagana, que `NoActiveMembership` barra antes
  // de chegar aqui; se chegar, fica "fixo" sem empresa em vez de quebrar.
  return 'fixed'
}

interface CompanyResolution {
  companyId: string | null
  /**
   * O valor que `?empresa` deveria ter; `undefined` = a URL está certa (ou
   * ainda não dá para saber).
   */
  urlFix?: string | null
  /** `?empresa` apontava para uma empresa fora das opções. */
  rejected: boolean
}

/**
 * A URL é a fonte da verdade; sem `?empresa`, vale a última escolha guardada
 * e, sem ela, o primeiro permitido — a primeira empresa, ou "Todas as
 * empresas" (`null`) para a Pagana sem vínculo.
 */
function resolveCompany(
  mode: CompanyContextMode,
  companies: WorkContextOption[],
  optionsKnown: boolean,
  fromUrl: string | null,
): CompanyResolution {
  if (mode === 'establishment') return { companyId: null, rejected: false }

  const allowsAll = mode === 'all-allowed'
  const fallback = allowsAll ? null : (companies[0]?.id ?? null)
  const isAllowed = (id: string) => companies.some((c) => c.id === id)

  // Catálogo ainda carregando (ou falhou): não há como provar que o valor é
  // inválido, então vale o que veio e nada é corrigido.
  if (!optionsKnown) {
    return { companyId: fromUrl ?? readStoredCompany(), rejected: false }
  }
  // Sem opção nenhuma (não Pagana sem vínculo): nada a resolver.
  if (!allowsAll && companies.length === 0) return { companyId: null, rejected: false }

  if (fromUrl !== null) {
    if (isAllowed(fromUrl)) return { companyId: fromUrl, rejected: false }
    return { companyId: fallback, urlFix: fallback, rejected: true }
  }

  const stored = readStoredCompany()
  const companyId = stored !== null && isAllowed(stored) ? stored : fallback
  return { companyId, urlFix: companyId === null ? undefined : companyId, rejected: false }
}

export function WorkContextProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const { pathname } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()

  const memberships = user?.memberships ?? NO_MEMBERSHIPS
  const mode = modeFor(user?.establishmentId, user?.pagana === true, memberships)

  const catalogQuery = useQuery({
    queryKey: queryKeys.companies.list({ limit: COMPANY_UNITS_PAGE_SIZE }),
    queryFn: () => listCompanies({ limit: COMPANY_UNITS_PAGE_SIZE }),
    enabled: mode === 'all-allowed',
    staleTime: 5 * 60_000,
  })

  const companies = useMemo<WorkContextOption[]>(() => {
    if (mode === 'establishment') return []
    if (mode === 'all-allowed') {
      return (catalogQuery.data?.items ?? []).map((c) => ({ id: c.id, name: c.name }))
    }
    return memberships.map((m) => ({ id: m.company.id, name: m.company.name }))
  }, [mode, catalogQuery.data, memberships])

  const optionsKnown = mode !== 'all-allowed' || catalogQuery.isSuccess
  const companyFromUrl = searchParams.get(COMPANY_PARAM) || null
  const resolution = useMemo(
    () => resolveCompany(mode, companies, optionsKnown, companyFromUrl),
    [mode, companies, optionsKnown, companyFromUrl],
  )
  const { companyId } = resolution

  const rawPeriod = searchParams.get(PERIOD_PARAM)
  const period = rawPeriod !== null && PERIOD_PATTERN.test(rawPeriod) ? rawPeriod : null
  const periodNeedsRemoval = rawPeriod !== null && period === null

  // Corrige a URL numa chamada só (duas no mesmo tique se atropelam), com
  // `replace` para o valor inválido não ficar no histórico.
  const warnedFor = useRef<string | null>(null)
  useEffect(() => {
    const companyNeedsFix = resolution.urlFix !== undefined && resolution.urlFix !== companyFromUrl
    if (!companyNeedsFix && !periodNeedsRemoval) {
      warnedFor.current = null
      return
    }

    // O ref segura o aviso duplicado do StrictMode (efeito roda duas vezes).
    if (resolution.rejected && warnedFor.current !== companyFromUrl) {
      warnedFor.current = companyFromUrl
      const shown =
        companies.find((c) => c.id === resolution.companyId)?.name ?? ALL_COMPANIES_LABEL
      notify.warning(
        'Empresa indisponível',
        `Você não tem acesso a essa empresa; mostrando ${shown}.`,
      )
    }

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (companyNeedsFix) {
          if (resolution.urlFix) next.set(COMPANY_PARAM, resolution.urlFix)
          else next.delete(COMPANY_PARAM)
        }
        if (periodNeedsRemoval) next.delete(PERIOD_PARAM)
        return next
      },
      { replace: true },
    )
  }, [resolution, companyFromUrl, periodNeedsRemoval, companies, setSearchParams])

  const membership = memberships.find((m) => m.company.id === companyId) ?? null
  // Salas vêm da API quando o vínculo é a empresa inteira ou quando não há
  // vínculo (Pagana escolhendo do catálogo); senão, as do próprio vínculo.
  const unitsFromApi =
    companyId !== null && (mode === 'all-allowed' || membership?.allUnits === true)

  const unitsQuery = useQuery({
    queryKey: queryKeys.companies.units(companyId ?? '', {
      active: true,
      limit: COMPANY_UNITS_PAGE_SIZE,
    }),
    queryFn: () =>
      listCompanyUnits(companyId as string, { active: true, limit: COMPANY_UNITS_PAGE_SIZE }),
    enabled: unitsFromApi,
    staleTime: 5 * 60_000,
  })

  const units = useMemo<WorkContextOption[]>(() => {
    if (unitsFromApi) {
      return (unitsQuery.data?.items ?? []).map((u) => ({ id: u.id, name: u.name }))
    }
    return membership?.units.map((u) => ({ id: u.id, name: u.name })) ?? []
  }, [unitsFromApi, unitsQuery.data, membership])
  const unitsLoading = unitsFromApi && unitsQuery.isPending

  const rawUnitIds = searchParams.getAll(UNIT_PARAM)
  const unitIdsKey = rawUnitIds.join('\u0000')
  const unitIds = useMemo(() => {
    const unique = [...new Set(unitIdsKey ? unitIdsKey.split('\u0000') : [])]
    // Enquanto as salas carregam não dá para filtrar; depois, só as da empresa.
    if (unitsLoading) return unique
    return unique.filter((id) => units.some((u) => u.id === id))
  }, [unitIdsKey, unitsLoading, units])

  const setCompanyId = useCallback(
    (id: string | null) => {
      if (mode === 'fixed' || mode === 'establishment') return
      if (id === companyId) return
      writeStoredCompany(id)
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        if (id) next.set(COMPANY_PARAM, id)
        else next.delete(COMPANY_PARAM)
        // Sala pertence à empresa: trocar uma invalida a outra.
        next.delete(UNIT_PARAM)
        return next
      })
      void queryClient.invalidateQueries({
        predicate: (q) => !COMPANY_INDEPENDENT_ROOTS.includes(String(q.queryKey[0])),
      })
    },
    [mode, companyId, setSearchParams, queryClient],
  )

  const setUnitIds = useCallback(
    (ids: string[]) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.delete(UNIT_PARAM)
        for (const id of new Set(ids)) next.append(UNIT_PARAM, id)
        return next
      })
    },
    [setSearchParams],
  )

  const setPeriod = useCallback(
    (p: string | null) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        if (p !== null && PERIOD_PATTERN.test(p)) next.set(PERIOD_PARAM, p)
        else next.delete(PERIOD_PARAM)
        return next
      })
    },
    [setSearchParams],
  )

  const supports = useMemo(() => contextSupportFor(pathname), [pathname])

  const value = useMemo<WorkContext>(
    () => ({
      mode,
      companies,
      companyId,
      setCompanyId,
      units,
      unitsLoading,
      unitIds,
      setUnitIds,
      period,
      setPeriod,
      supports,
    }),
    [
      mode,
      companies,
      companyId,
      setCompanyId,
      units,
      unitsLoading,
      unitIds,
      setUnitIds,
      period,
      setPeriod,
      supports,
    ],
  )

  return <WorkContextContext.Provider value={value}>{children}</WorkContextContext.Provider>
}
