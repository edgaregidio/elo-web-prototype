import { PageHeader } from '../components/@core/PageHeader'
import { usePermission } from '../features/auth/hooks/use-permission'
import { GlobalFilterSection } from '../features/sync-config/components/GlobalFilterSection'
import { toFilterBody } from '../features/sync-config/sync-config-state'
import type {
  SyncConfigStatusResponse,
  SyncConfigView,
} from '../features/sync-config/types/sync-config.types'
import { PolicySection } from '../features/sync-policy/components/PolicySection'
import { SyncStatusStrip } from '../features/sync-policy/components/SyncStatusStrip'
import { useCachedQueryData } from '../hooks/use-cached-query-data'
import { queryKeys } from '../lib/query/query-keys'

const ANCHORS = [
  { id: 'status', label: 'Status' },
  { id: 'recorte', label: 'Recorte global' },
  { id: 'politica', label: 'Política e efeito combinado' },
]

/**
 * "Sincronização com o TSE" (PP-345): o recorte global (PP-235) e a política
 * por empresa/unidade no MESMO lugar, com o efeito combinado dos dois portões
 * visível em cada empresa e unidade.
 *
 * A rota abre para quem pode UMA das duas coisas (`ROUTE_PERMISSIONS`); cada
 * seção é editável só com a sua permissão:
 *
 * - **Recorte global**: superadmin Pagana com `canManageGlobalSyncConfig` —
 *   o que a API exige até para LER `/sync-config`. Para os demais, uma nota,
 *   sem nenhuma chamada que daria 403.
 * - **Política**: `canConfigureCompanySync` edita; sem ela, quem lê a
 *   estrutura (`canViewCompanyStructure`) vê só leitura.
 */
export function SyncConfig() {
  const { can, isPagana } = usePermission()
  const canGlobal = isPagana && can('canManageGlobalSyncConfig')
  const canPolicy = can('canConfigureCompanySync')
  const canStructure = can('canViewCompanyStructure')

  // O filtro EM VIGOR lá, lido pela seção do recorte (só ela consulta).
  const status = useCachedQueryData<SyncConfigStatusResponse>(queryKeys.syncConfig.status())
  const view = useCachedQueryData<SyncConfigView>(queryKeys.syncConfig.detail())
  const filter = canGlobal ? (status?.remote.filter ?? null) : null
  // O rascunho SALVO ainda não processado: o efeito "quando processado".
  const draftFilter =
    canGlobal && view?.draft && view.draftDiffersFromPublished ? toFilterBody(view.draft) : null

  return (
    <div className="flex flex-col gap-6 pb-10 px-1">
      <div>
        <PageHeader
          breadcrumb={[
            { label: 'Início', to: '/' },
            { label: 'Administração' },
            { label: 'Sincronização com o TSE' },
          ]}
          title="Sincronização com o TSE"
          subtitle="O que entra no Elo vindo do TSE depende de dois portões: o recorte global (quais empresas, unidades, parceiros e tipos de brinde) e a política de cada empresa ou unidade (se sincroniza e desde quando). Só sincroniza o que passa pelos dois."
        />
        <nav
          aria-label="Seções"
          className="mt-4 flex flex-wrap gap-1 border-b border-border"
        >
          {ANCHORS.map((anchor) => (
            <a
              key={anchor.id}
              href={`#${anchor.id}`}
              className="border-b-2 border-transparent px-4 py-2 text-xs font-semibold uppercase tracking-wider text-text-muted transition-colors hover:border-primary hover:text-primary dark:hover:border-purple-400 dark:hover:text-purple-200"
            >
              {anchor.label}
            </a>
          ))}
        </nav>
      </div>

      <section id="status" aria-label="Status">
        <SyncStatusStrip canGlobal={canGlobal} canPolicy={canPolicy} />
      </section>

      <section id="recorte" aria-label="Recorte global">
        {canGlobal ? (
          <GlobalFilterSection />
        ) : (
          <div className="rounded-2xl border border-border bg-card p-6">
            <h2 className="text-lg md:text-xl font-semibold tracking-tight text-text-base">Recorte global</h2>
            <p role="note" className="mt-2 text-sm font-normal text-text-muted">
              O recorte global é gerido pelo super-admin da Pagana e não pode ser lido por esta
              conta. O efeito combinado abaixo mostra só o portão da política.
            </p>
          </div>
        )}
      </section>

      <section id="politica" aria-label="Política e efeito combinado" className="space-y-4">
        <div>
          <h2 className="text-lg md:text-xl font-semibold tracking-tight text-text-base">
            Política por empresa e unidade
          </h2>
          <p className="mt-1 text-sm font-normal text-text-muted">
            Cada empresa e unidade com o efeito dos dois portões. Ativar uma unidade faz a empresa
            passar a listar unidades: as outras, sem política própria, deixam de sincronizar.
          </p>
        </div>
        {canStructure ? (
          <PolicySection canEdit={canPolicy} filter={filter} draftFilter={draftFilter} />
        ) : (
          <p role="note" className="text-sm font-normal text-text-muted">
            Listar as empresas e unidades requer a permissão canViewCompanyStructure.
          </p>
        )}
      </section>
    </div>
  )
}
