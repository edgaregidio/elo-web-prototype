import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronsDown, ChevronsUp, Search } from 'lucide-react'
import { PageHeader } from '../components/@core/PageHeader'
import { listCompanies } from '../features/companies/api/companies-api'
import { listStructurePending } from '../features/structure/api/structure-api'
import type { StructurePendingItem } from '../features/structure/types/structure.types'
import { CompanyBox } from '../features/structure/CompanyBox'
import { PendingPanel } from '../features/structure/PendingPanel'
import { queryKeys } from '../lib/query/query-keys'

type View = 'tree' | 'pending'

/** O teto de `limit` em `GET /structure/pending` (`@Max(100)` no DTO da API). */
const PENDING_PAGE_LIMIT = 100

/**
 * Todas as pendências, página a página no teto da API. A fila do Dia 1 é para
 * ser vista inteira: `limit=200` era 400 sempre, e uma página só cortaria o
 * resto sem aviso (review high da release PP-26).
 */
async function listAllPending(): Promise<{ items: StructurePendingItem[]; total: number }> {
  const items: StructurePendingItem[] = []
  let offset = 0
  while (true) {
    const page = await listStructurePending({ limit: PENDING_PAGE_LIMIT, offset })
    // A mesma tranca do `allPages`: página fora do offset pedido, ou vazia
    // antes do total, falha em vez de girar sem fim ou virar meia fila.
    if (page.offset !== offset || (page.items.length === 0 && offset < page.total)) {
      throw new Error('A API não retornou a página de pendências solicitada.')
    }
    items.push(...page.items)
    offset += page.items.length
    if (offset >= page.total) return { items, total: page.total }
  }
}

/**
 * `/estrutura` (PP-107, escopo reduzido): árvore empresa → sala, leitura
 * apenas. Fora desta entrega, cada um com sua própria dependência ainda não
 * mergeada — ver o comentário da PP-107 no Jira e
 * docs/superpowers/specs se existir uma spec:
 * - sem contexto de empresa (PP-98): mostra TODAS as empresas que
 *   `canViewCompanyStructure` já enxerga hoje, não só as do contexto;
 * - sem editar política de sincronização (PP-345, o dono da tarefa pediu
 *   pra reaproveitar `src/features/sync-policy/` de lá, ainda não mergeado);
 * - sem parceiros classificados / tipos de brinde por empresa (depende do
 *   campo `companies` do establishment, PP-103, ainda não mergeado);
 * - sem indicação de "herdada da empresa" na sala (a API não expõe a
 *   política PRÓPRIA separada da efetiva fora do componente da PP-345).
 */
export function Structure() {
  const [search, setSearch] = useState('')
  const [view, setView] = useState<View>('tree')
  const [expandedCompanyIds, setExpandedCompanyIds] = useState<ReadonlySet<string>>(new Set())

  const companiesQuery = useQuery({
    queryKey: queryKeys.companies.list({ limit: 200 }),
    queryFn: () => listCompanies({ limit: 200 }),
  })
  const pendingQuery = useQuery({
    queryKey: queryKeys.structure.pending({ all: true }),
    queryFn: () => listAllPending(),
  })

  const companies = companiesQuery.data?.items ?? []
  const pendingItems = pendingQuery.data?.items ?? []

  const normalizedSearch = search.trim().toLowerCase()
  const visibleCompanies = normalizedSearch
    ? companies.filter(
        (company) =>
          company.name.toLowerCase().includes(normalizedSearch) ||
          company.acronym?.toLowerCase().includes(normalizedSearch),
      )
    : companies

  function toggleCompany(id: string) {
    setExpandedCompanyIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function expandAll() {
    setExpandedCompanyIds(new Set(companies.map((company) => company.id)))
  }

  function collapseAll() {
    setExpandedCompanyIds(new Set())
  }

  function jumpToCompany(companyId: string) {
    setView('tree')
    setExpandedCompanyIds((current) => new Set(current).add(companyId))
    // A caixa já existe no DOM (só as salas de dentro dependem de `expanded`),
    // então o scroll não precisa esperar nenhum fetch — só o próximo paint,
    // pra `view` virar 'tree' primeiro se a fila estava aberta.
    requestAnimationFrame(() => {
      const target = document.getElementById(`company-box-${companyId}`)
      // `scrollIntoView` não existe no jsdom dos testes — guarda defensiva,
      // não um polyfill: o scroll é só conveniência visual, nunca algo que um
      // teste precisa afirmar que aconteceu.
      target?.scrollIntoView?.({ block: 'center' })
    })
  }

  return (
    <div className="flex flex-col gap-6 pb-10 px-1">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Estrutura' }]}
        title="Estrutura"
        subtitle="Empresas e salas, com a política de sincronização efetiva."
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar empresa..."
            className="h-11 w-full rounded-xl border border-border bg-input pl-9 pr-4 text-sm text-text-base outline-none focus:border-primary"
          />
        </div>
        <button
          type="button"
          onClick={expandAll}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs font-semibold text-text-base hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
        >
          <ChevronsDown size={14} /> Expandir tudo
        </button>
        <button
          type="button"
          onClick={collapseAll}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs font-semibold text-text-base hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
        >
          <ChevronsUp size={14} /> Recolher tudo
        </button>
      </div>

      <div className="flex gap-1 border-b border-border">
        <button
          type="button"
          onClick={() => setView('tree')}
          className={`px-4 py-2 text-xs uppercase tracking-wider border-b-2 ${
            view === 'tree'
              ? 'border-primary text-primary font-semibold'
              : 'border-transparent text-text-muted font-medium hover:text-text-base'
          }`}
        >
          Estrutura
        </button>
        <button
          type="button"
          onClick={() => setView('pending')}
          className={`px-4 py-2 text-xs uppercase tracking-wider border-b-2 ${
            view === 'pending'
              ? 'border-primary text-primary'
              : 'border-transparent text-text-muted hover:text-text-base'
          }`}
        >
          Pendências {pendingQuery.isSuccess && `(${pendingQuery.data.total})`}
        </button>
      </div>

      {view === 'tree' ? (
        <div className="space-y-4">
          {companiesQuery.isPending && (
            <p role="status" className="text-sm font-bold text-text-muted">
              Carregando empresas...
            </p>
          )}
          {companiesQuery.isError && (
            <div className="text-center py-6">
              <p role="alert" className="text-sm font-bold text-red-500">
                Não foi possível carregar as empresas.
              </p>
              <button
                type="button"
                onClick={() => void companiesQuery.refetch()}
                className="mt-3 text-sm font-semibold text-primary cursor-pointer"
              >
                Tentar novamente
              </button>
            </div>
          )}
          {companiesQuery.isSuccess && visibleCompanies.length === 0 && (
            <p className="text-sm text-text-muted">Nenhuma empresa encontrada.</p>
          )}
          {visibleCompanies.map((company) => (
            <CompanyBox
              key={company.id}
              company={company}
              expanded={expandedCompanyIds.has(company.id)}
              onToggle={() => toggleCompany(company.id)}
            />
          ))}
        </div>
      ) : (
        <>
          {pendingQuery.isPending && (
            <p role="status" className="text-sm font-bold text-text-muted">
              Carregando pendências...
            </p>
          )}
          {pendingQuery.isError && (
            <div className="text-center py-6">
              <p role="alert" className="text-sm font-bold text-red-500">
                Não foi possível carregar as pendências.
              </p>
              <button
                type="button"
                onClick={() => void pendingQuery.refetch()}
                className="mt-3 text-sm font-semibold text-primary cursor-pointer"
              >
                Tentar novamente
              </button>
            </div>
          )}
          {pendingQuery.isSuccess && (
            <PendingPanel
              items={pendingItems}
              companies={companies}
              onJumpToCompany={jumpToCompany}
            />
          )}
        </>
      )}
    </div>
  )
}
