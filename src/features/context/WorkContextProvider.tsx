import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { notify } from '../../components/@core/CustomToast'
import { queryKeys } from '../../lib/query/query-keys'
import { useAuth } from '../auth/context/use-auth'
import { usePermission } from '../auth/hooks/use-permission'
import type { Membership } from '../auth/types/auth.types'
import {
  COMPANY_UNITS_PAGE_SIZE,
  listCompanies,
  listCompanyUnits,
} from '../companies/api/companies-api'
import { unitsComeFromApi } from '../companies/lib/units-from-api'
import { COMPANY_PARAM, PERIOD_PARAM, UNIT_PARAM } from './context-params'
import { contextSupportFor } from './context-support'
import { isValidPeriod } from './current-period'
import { WorkContextContext } from './use-work-context'
import type { CompanyContextMode, WorkContext, WorkContextOption } from './use-work-context'
import { readStoredCompany, writeStoredCompany } from './work-context-storage'

const ALL_COMPANIES_LABEL = 'Todas as empresas'
/**
 * `?empresa=todas`: a escolha explícita de "Todas as empresas" (Pagana sem
 * vínculo). Sem um valor próprio na URL, voltar no histórico até essa escolha
 * caía numa URL sem `?empresa`, lida como "a empresa da sessão" — e o usuário
 * não conseguia voltar para a visão sem filtro.
 */
const ALL_COMPANIES_PARAM = 'todas'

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
 * A URL é a fonte da verdade (`?empresa=todas` é "Todas as empresas"); sem
 * `?empresa`, vale a escolha já validada nesta sessão (navegação sem
 * `?empresa` — breadcrumb, atalho da Início, `navigate()`, redirecionamento
 * de permissão), depois a última escolha guardada e, sem nenhuma das duas, o
 * padrão — a primeira empresa, ou "Todas as empresas" (`null`) para a Pagana
 * sem vínculo. Um `?empresa` recusado cai no mesmo caminho (sessão/guardada
 * válida → padrão), para a URL ser corrigida uma vez só e o aviso nomear o
 * que de fato aparece.
 *
 * `sessionCompany`: `undefined` = nenhuma escolha nesta sessão; `null` =
 * escolheu "Todas as empresas".
 */
function resolveCompany(
  mode: CompanyContextMode,
  companies: WorkContextOption[],
  optionsKnown: boolean,
  fromUrl: string | null,
  sessionCompany: string | null | undefined,
  supportsCompany: boolean,
): CompanyResolution {
  if (mode === 'establishment') return { companyId: null, rejected: false }

  // Catálogo da Pagana carregando ou com erro: nada foi validado, então
  // vale "Todas as empresas" (sempre permitido) e a URL fica como está até
  // o catálogo aprovar ou recusar o valor. Id não validado nunca vira
  // `companyId` nem chega a uma chamada da API.
  if (!optionsKnown) return { companyId: null, rejected: false }

  const allowsAll = mode === 'all-allowed'
  // Sem opção nenhuma (não Pagana sem vínculo): nada a resolver.
  if (!allowsAll && companies.length === 0) return { companyId: null, rejected: false }

  if (allowsAll && fromUrl === ALL_COMPANIES_PARAM) return { companyId: null, rejected: false }

  const isAllowed = (id: string) => companies.some((c) => c.id === id)
  if (fromUrl !== null && isAllowed(fromUrl)) return { companyId: fromUrl, rejected: false }

  // "Todas" escolhida nesta sessão vale mais que a guardada (que outra aba
  // pode ter reescrito); fora do `all-allowed`, `null` não é escolha válida.
  const explicitAll = allowsAll && sessionCompany === null
  const sessionChoice =
    sessionCompany !== null && sessionCompany !== undefined && isAllowed(sessionCompany)
      ? sessionCompany
      : null
  const stored = readStoredCompany()
  const fallback = explicitAll
    ? null
    : (sessionChoice ?? (stored !== null && isAllowed(stored) ? stored : null))
  const defaultId = allowsAll ? null : companies[0].id
  const companyId = fallback ?? defaultId
  const rejected = fromUrl !== null
  // Uma escolha de verdade nesta sessão — pelo seletor (`setCompanyId`) ou
  // por um `?empresa` já validado antes (a captura abaixo, `urlCompanySeen`)
  // — grava na URL mesmo sem a tela filtrar por empresa, porque é o que faz
  // sobreviver a uma navegação sem `?empresa` (breadcrumb, `navigate()`...).
  // SEM uma escolha (caindo na guardada ou no padrão só porque é o que há),
  // só grava se a tela atual de fato usa `?empresa` — nenhuma o faz até a
  // PP-105, então a maioria das navegações não ganha mais uma segunda,
  // escrevendo um parâmetro sem efeito em troca de nada.
  const explicitSessionChoice = explicitAll || sessionChoice !== null
  const shouldWriteUrl = rejected || explicitSessionChoice || supportsCompany
  // Sem `?empresa` e caindo em "Todas as empresas" por padrão, a URL já está
  // certa; uma escolha (empresa ou "Todas" explícita) vai para a URL, para o
  // histórico guardar cada entrada com o seu valor.
  const urlFix = !shouldWriteUrl
    ? undefined
    : companyId !== null
      ? companyId
      : explicitAll
        ? ALL_COMPANIES_PARAM
        : rejected
          ? null
          : undefined
  return { companyId, urlFix, rejected }
}

/** Mesmos itens, mesma ordem. */
function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

export function WorkContextProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { can, isPermissionsCatalogLoading } = usePermission()
  const { pathname } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()

  const memberships = user?.memberships ?? NO_MEMBERSHIPS
  const mode = modeFor(user?.establishmentId, user?.pagana === true, memberships)
  const supports = useMemo(() => contextSupportFor(pathname, can), [pathname, can])

  /**
   * Em vez do `prev` do updater funcional do `setSearchParams`: no React
   * Router 7, `prev` é o snapshot da RENDERIZAÇÃO (não a URL do momento), e
   * os efeitos dos filhos rodam antes do efeito de correção abaixo. Se um
   * filho escreve a URL ao montar (por exemplo `BeneficiaryList` limpando um
   * `?classification=` inválido), construir a correção a partir do `prev`
   * desfaz essa escrita por cima — mesmo problema que `use-list-state.ts` já
   * documenta e evita com este mesmo padrão de ref.
   */
  const searchParamsRef = useRef(searchParams)
  useEffect(() => {
    searchParamsRef.current = searchParams
  })

  // `GET /companies` exige `canViewCompanyStructure`: sem ela, o pedido só
  // daria 403 em toda página. A Pagana sem vínculo e sem essa permissão fica
  // sem seletor — só "Todas as empresas", com as opções conhecidas (vazias).
  const canListCompanies = can('canViewCompanyStructure')

  // Uma página só: com mais de 200 empresas, as de fora seriam recusadas
  // como sem acesso. TODO(PP-105): paginar/buscar quando o catálogo crescer.
  const catalogQuery = useQuery({
    queryKey: queryKeys.companies.list({ limit: COMPANY_UNITS_PAGE_SIZE }),
    queryFn: () => listCompanies({ limit: COMPANY_UNITS_PAGE_SIZE }),
    enabled: mode === 'all-allowed' && canListCompanies,
    staleTime: 5 * 60_000,
  })

  const companies = useMemo<WorkContextOption[]>(() => {
    if (mode === 'establishment') return []
    if (mode === 'all-allowed') {
      return (catalogQuery.data?.items ?? []).map((c) => ({ id: c.id, name: c.name }))
    }
    return memberships.map((m) => ({ id: m.company.id, name: m.company.name }))
  }, [mode, catalogQuery.data, memberships])

  // `data`, não `isSuccess`: um refetch que falha (staleTime vencido, foco
  // na janela) joga `isSuccess` para `false` mesmo com
  // o catálogo anterior ainda em `data` — e derrubaria a empresa validada
  // para "Todas as empresas" até o próximo refetch dar certo.
  // Sem a permissão (e com o catálogo de permissões já carregado para dizer
  // isso), as opções são conhecidas: nenhuma empresa além de "Todas".
  const optionsKnown =
    mode !== 'all-allowed' ||
    (canListCompanies ? catalogQuery.data !== undefined : !isPermissionsCatalogLoading)
  const companyFromUrl = searchParams.get(COMPANY_PARAM) || null

  // Última empresa validada nesta sessão (aba/carregamento): sobrevive a uma
  // navegação que não carrega `?empresa` (breadcrumb, atalho da Início,
  // `navigate()`, redirecionamento de permissão) sem cair para o localStorage,
  // que pode estar desatualizado. Um `?empresa` na URL sempre vale mais.
  // Só é atualizada por uma validação de verdade — um `?empresa` que bateu
  // com as opções (inclusive `?empresa=todas`), ou uma escolha explícita via
  // `setCompanyId` (que grava `null` para "Todas as empresas") — nunca por
  // um resultado de fallback (guardada/padrão), que não é uma decisão desta
  // sessão. `undefined` = nenhuma escolha ainda. Estado (não ref): o valor
  // entra na resolução durante a renderização, e um ref não pode ser lido aí.
  const [sessionCompany, setSessionCompany] = useState<string | null | undefined>(undefined)
  const resolution = useMemo(
    () =>
      resolveCompany(
        mode,
        companies,
        optionsKnown,
        companyFromUrl,
        sessionCompany,
        supports.company,
      ),
    [mode, companies, optionsKnown, companyFromUrl, sessionCompany, supports.company],
  )
  const { companyId } = resolution

  // Ajuste de estado durante a renderização (não um efeito): o primeiro
  // `?empresa` validado nesta sessão vira o padrão para quando uma navegação
  // futura não trouxer `?empresa`. `fromUrl` já resolve sozinho no
  // `resolveCompany` acima; isto só GRAVA o valor para depois.
  //
  // `urlCompanySeen` (não `sessionCompany`) é o que compara: `setCompanyId`
  // também escreve a URL, e essa escrita chega numa renderização própria,
  // depois da de `sessionCompany` — comparar direto com `sessionCompany`
  // reagiria a essa defasagem e reescreveria por cima da escolha explícita
  // antes da URL alcançá-la. Comparando com "a última URL já vista" em vez
  // disso, uma troca só dispara a captura quando `?empresa` de fato muda.
  const [urlCompanySeen, setUrlCompanySeen] = useState<string | null>(null)
  if (optionsKnown && companyFromUrl !== urlCompanySeen) {
    setUrlCompanySeen(companyFromUrl)
    if (mode === 'all-allowed' && companyFromUrl === ALL_COMPANIES_PARAM) {
      setSessionCompany(null)
    } else if (companyFromUrl !== null && companies.some((c) => c.id === companyFromUrl)) {
      setSessionCompany(companyFromUrl)
    }
  }

  const rawPeriod = searchParams.get(PERIOD_PARAM)
  const period = isValidPeriod(rawPeriod) ? rawPeriod : null
  const periodNeedsRemoval = rawPeriod !== null && period === null

  const membership = memberships.find((m) => m.company.id === companyId) ?? null
  // Mesma regra da emissão de voucher (`unitsComeFromApi`): da API sem
  // vínculo, com vínculo da empresa inteira ou com todas as salas do vínculo
  // desativadas; senão, as do próprio vínculo.
  const unitsFromApi = companyId !== null && unitsComeFromApi(mode === 'all-allowed', membership)

  // Só busca as salas onde a tela filtra por sala: até a PP-105 nenhuma
  // filtra, e a consulta seria um pedido desperdiçado em toda página.
  const fetchUnits = unitsFromApi && supports.unit

  const unitsQuery = useQuery({
    queryKey: queryKeys.companies.units(companyId ?? '', {
      active: true,
      limit: COMPANY_UNITS_PAGE_SIZE,
    }),
    queryFn: () =>
      listCompanyUnits(companyId as string, { active: true, limit: COMPANY_UNITS_PAGE_SIZE }),
    enabled: fetchUnits,
    staleTime: 5 * 60_000,
  })

  const units = useMemo<WorkContextOption[]>(() => {
    if (unitsFromApi) {
      return (unitsQuery.data?.items ?? []).map((u) => ({ id: u.id, name: u.name }))
    }
    return membership?.units.map((u) => ({ id: u.id, name: u.name })) ?? []
  }, [unitsFromApi, unitsQuery.data, membership])
  const unitsLoading = fetchUnits && unitsQuery.isPending
  // Só dá para julgar `?sala` com a empresa validada e as salas dela em mãos
  // (carregando, com erro ou sem buscar, as salas da URL ficam onde estão).
  // `data`, não `isSuccess`, pelo mesmo motivo do `optionsKnown`: um refetch
  // que falha não pode apagar as salas que já estão em `data`.
  const unitsKnown = optionsKnown && (!unitsFromApi || unitsQuery.data !== undefined)

  const { unitIds, unitsNeedCleanup } = useMemo(() => {
    const raw = searchParams.getAll(UNIT_PARAM)
    if (!unitsKnown) return { unitIds: [], unitsNeedCleanup: false }
    const valid = [...new Set(raw)].filter((id) => units.some((u) => u.id === id))
    return { unitIds: valid, unitsNeedCleanup: !sameIds(raw, valid) }
  }, [searchParams, unitsKnown, units])

  // Corrige a URL numa chamada só (duas no mesmo tique se atropelam), com
  // `replace` para o valor inválido não ficar no histórico.
  const warnedFor = useRef<string | null>(null)
  useEffect(() => {
    const companyNeedsFix = resolution.urlFix !== undefined && resolution.urlFix !== companyFromUrl
    if (!companyNeedsFix && !periodNeedsRemoval && !unitsNeedCleanup) {
      warnedFor.current = null
      return
    }

    // O ref segura o aviso duplicado do StrictMode (efeito roda duas vezes).
    if (companyNeedsFix && resolution.rejected && warnedFor.current !== companyFromUrl) {
      warnedFor.current = companyFromUrl
      const shown =
        companies.find((c) => c.id === resolution.companyId)?.name ?? ALL_COMPANIES_LABEL
      notify.warning(
        'Empresa indisponível',
        `Você não tem acesso a essa empresa; mostrando ${shown}.`,
      )
    }

    const next = new URLSearchParams(searchParamsRef.current)
    if (companyNeedsFix) {
      if (resolution.urlFix) next.set(COMPANY_PARAM, resolution.urlFix)
      else next.delete(COMPANY_PARAM)
    }
    if (periodNeedsRemoval) next.delete(PERIOD_PARAM)
    if (unitsNeedCleanup) {
      next.delete(UNIT_PARAM)
      for (const id of unitIds) next.append(UNIT_PARAM, id)
    }
    searchParamsRef.current = next
    setSearchParams(next, { replace: true })
  }, [
    resolution,
    companyFromUrl,
    periodNeedsRemoval,
    unitsNeedCleanup,
    unitIds,
    companies,
    setSearchParams,
  ])

  const setCompanyId = useCallback(
    (id: string | null) => {
      if (mode === 'fixed' || mode === 'establishment') return
      if (id === companyId) return
      // Só opções permitidas: "Todas" (`null`) só para a Pagana sem vínculo.
      const allowed = id === null ? mode === 'all-allowed' : companies.some((c) => c.id === id)
      if (!allowed) return
      // Escolha explícita nesta sessão — inclusive `null` ("Todas as
      // empresas", `?empresa=todas` na URL).
      setSessionCompany(id)
      writeStoredCompany(id)
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.set(COMPANY_PARAM, id ?? ALL_COMPANIES_PARAM)
        // Sala pertence à empresa: trocar uma invalida a outra.
        next.delete(UNIT_PARAM)
        // Como os filtros de lista de antes: o resultado muda, então a
        // página (e o offset que ela vira) não vale mais.
        next.delete('page')
        return next
      })
      // Nenhuma invalidação até a PP-105: nenhuma API lê `companyId` hoje
      // (nem vouchers, nem dashboard, nem parceiros...), então invalidar
      // tudo só pagava uma rodada de rede pra receber de volta os MESMOS
      // dados — e ainda disparava o refetch falho que o comentário de
      // `optionsKnown`/`unitsKnown` tem que contornar. Quando a PP-105 puser
      // `companyId` nas chaves das consultas que de fato filtram por
      // empresa, trocar passa a servir sozinho outra entrada do cache —
      // sem precisar invalidar nada, do mesmo jeito que já vale para
      // `companies`/`units` hoje.
    },
    [mode, companyId, companies, setSearchParams],
  )

  const setUnitIds = useCallback(
    (ids: string[]) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.delete(UNIT_PARAM)
        for (const id of new Set(ids)) next.append(UNIT_PARAM, id)
        next.delete('page')
        return next
      })
    },
    [setSearchParams],
  )

  // `replace`: ajustar o período é refinar a mesma tela, não uma navegação
  // nova — cada mês tentado não vira uma entrada no histórico.
  const setPeriod = useCallback(
    (p: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (isValidPeriod(p)) next.set(PERIOD_PARAM, p)
          else next.delete(PERIOD_PARAM)
          next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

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
