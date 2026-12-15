import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { PageHeader } from '../../components/@core/PageHeader'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { AuditTrailTab } from '../../features/audit/components/AuditTrailTab'
import { SecurityEventsTab } from '../../features/audit/components/SecurityEventsTab'

type Tab = 'trilha' | 'seguranca'

/**
 * `/auditoria` (PP-108): Trilha (`canViewAudit`) e Segurança
 * (`canViewSecurityEvents`), cada uma só visível para quem tem a
 * respectiva flag. Sem nenhuma das duas, a ROTA inteira não abre — o gate
 * fica em `route-permissions.ts`/`routes.tsx` (`{any: [...]}`), esta
 * página só decide qual aba mostrar quando o usuário tem só uma.
 */
export function AuditPage() {
  const { hasPermission } = usePermission()
  const canViewAudit = hasPermission('canViewAudit')
  const canViewSecurityEvents = hasPermission('canViewSecurityEvents')
  const [chosenTab, setTab] = useState<Tab>(canViewAudit ? 'trilha' : 'seguranca')
  // Derivada: se as permissões mudarem depois da montagem (catálogo ainda
  // carregando), a aba cai na que o usuário pode ver, nunca num corpo vazio.
  const tab: Tab =
    chosenTab === 'trilha' && !canViewAudit
      ? 'seguranca'
      : chosenTab === 'seguranca' && !canViewSecurityEvents
        ? 'trilha'
        : chosenTab

  if (!canViewAudit && !canViewSecurityEvents) {
    return <Navigate to="/" replace />
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader
        breadcrumb={[
          { label: 'Início', to: '/' },
          { label: 'Administração' },
          { label: 'Auditoria' },
        ]}
        title="Auditoria"
        subtitle="Trilha de ações e eventos de segurança registrados pela plataforma."
      />

      <div
        role="tablist"
        aria-label="Abas de auditoria"
        className="flex items-center gap-1 bg-card border border-border p-1.5 rounded-2xl w-fit"
      >
        {canViewAudit && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'trilha'}
            onClick={() => setTab('trilha')}
            className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
              tab === 'trilha' ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
            }`}
          >
            Trilha
          </button>
        )}
        {canViewSecurityEvents && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'seguranca'}
            onClick={() => setTab('seguranca')}
            className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
              tab === 'seguranca' ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
            }`}
          >
            Segurança
          </button>
        )}
      </div>

      {tab === 'trilha' && canViewAudit && <AuditTrailTab />}
      {tab === 'seguranca' && canViewSecurityEvents && <SecurityEventsTab />}
    </div>
  )
}
