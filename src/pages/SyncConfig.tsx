import { usePermission } from '../features/auth/hooks/use-permission'
import { GlobalFilterSection } from '../features/sync-config/components/GlobalFilterSection'
import { documentsEqual } from '../features/sync-config/sync-config-state'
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
  const draft = canGlobal && view?.draft ? view.draft : null
  const draftFilter =
    draft && filter && !documentsEqual(draft, filter)
      ? {
          tenants: draft.tenants,
          units: draft.units,
          partners: draft.partners,
          giftTypes: draft.giftTypes,
        }
      : null

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <div>
        <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
          Sincronização com o TSE
        </h1>
        <p className="mt-1 text-sm md:text-base font-medium text-text-muted">
          O que entra no Elo vindo do TSE depende de dois portões: o recorte global (quais empresas,
          unidades, parceiros e tipos de brinde) e a política de cada empresa ou unidade (se
          sincroniza e desde quando). Só sincroniza o que passa pelos dois.
        </p>
        <nav aria-label="Seções" className="mt-3 flex flex-wrap gap-3 text-sm font-bold">
          {ANCHORS.map((anchor) => (
            <a key={anchor.id} href={`#${anchor.id}`} className="text-primary hover:underline">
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
          <div className="rounded-3xl border border-border bg-card p-6">
            <h2 className="text-2xl font-black tracking-tighter text-text-base">Recorte global</h2>
            <p role="note" className="mt-2 text-sm font-semibold text-text-muted">
              O recorte global é gerido pelo super-admin da Pagana e não pode ser lido por esta
              conta. O efeito combinado abaixo mostra só o portão da política.
            </p>
          </div>
        )}
      </section>

      <section id="politica" aria-label="Política e efeito combinado" className="space-y-4">
        <div>
          <h2 className="text-2xl font-black tracking-tighter text-text-base">
            Política por empresa e unidade
          </h2>
          <p className="mt-1 text-sm font-medium text-text-muted">
            Cada empresa e unidade com o efeito dos dois portões. Ativar uma unidade faz a empresa
            passar a listar unidades: as outras, sem política própria, deixam de sincronizar.
          </p>
        </div>
        {canStructure ? (
          <PolicySection canEdit={canPolicy} filter={filter} draftFilter={draftFilter} />
        ) : (
          <p role="note" className="text-sm font-semibold text-text-muted">
            Listar as empresas e unidades requer a permissão canViewCompanyStructure.
          </p>
        )}
      </section>
    </div>
  )
}
