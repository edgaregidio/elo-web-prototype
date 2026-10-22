import { Link } from 'react-router-dom'
import { usePermission } from '../features/auth/hooks/use-permission'
import { type NavLeaf, visibleNav } from '../components/@core/nav-items'
import { PageHeader } from '../components/@core/PageHeader'
import { canIssueDirectly } from '../features/vouchers/can-issue-directly'
import { AdminBlock } from './home/AdminBlock'
import { FinanceBlock } from './home/FinanceBlock'
import { OperationsBlock } from './home/OperationsBlock'

/**
 * Início por perfil (PP-98, spec §3.1): um bloco por permissão efetiva, na
 * ordem Administrativo → Financeiro → Operacional — vários podem aparecer
 * juntos. Sem nenhum bloco aplicável, os atalhos do menu visível (o
 * placeholder original da Task 3) continuam servindo de página inicial.
 */
export function Home() {
  const { user, can, isCentral } = usePermission()
  const showAdmin = can('canManageUsers')
  // O Operacional é o perfil de quem emite (`canIssueVouchers`, spec §3.1),
  // e só aparece se tiver o que mostrar. Conta de parceiro também carrega
  // `canIssueVouchers` (D11), mas não emite pela web nem vê o bloco — sem
  // esta regra ela ganhava um card só com o título, que ainda escondia o
  // Financeiro e os atalhos. Fora dela, quem tem `canIssueVouchers` sempre
  // tem o botão "Emitir voucher" (`canIssueDirectly`), então o card nunca
  // fica vazio; `canReadQrCodeAndCode` sozinho não é perfil Operacional.
  const showOperations = canIssueDirectly(user, can('canIssueVouchers'))
  // Financeiro e Operacional não se repetem: quem vê o Operacional fica com ele.
  const showFinance = can('canReviewStatements') && !showOperations
  const hasProfileBlock = showAdmin || showFinance || showOperations

  const shortcuts: NavLeaf[] = visibleNav(can, isCentral)
    .flatMap((entry) => (entry.kind === 'leaf' ? [entry] : entry.children))
    .filter((leaf) => leaf.to !== '/')

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader breadcrumb={[{ label: 'Início', to: '/' }]} title="Início" />

      {hasProfileBlock ? (
        <div className="flex flex-col gap-6 md:gap-8">
          {showAdmin && <AdminBlock />}
          {showFinance && <FinanceBlock />}
          {showOperations && <OperationsBlock />}
        </div>
      ) : (
        <nav aria-label="Atalhos">
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shortcuts.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  className="flex items-center gap-4 rounded-3xl border border-border bg-card p-5 font-bold text-text-base shadow-sm transition-colors hover:border-primary hover:text-primary"
                >
                  <Icon size={22} className="flex-shrink-0 text-primary" />
                  <span>{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  )
}
