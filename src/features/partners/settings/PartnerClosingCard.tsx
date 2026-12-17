import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, CalendarDays, Landmark, Pencil } from 'lucide-react'
import { Can } from '../../auth/components/Can'
import { usePermission } from '../../auth/hooks/use-permission'
import { updateEstablishment } from '../../establishments/api/establishments-api'
import type { Establishment } from '../../establishments/types/establishment.types'
import { listCompanies } from '../../companies/api/companies-api'
import { listStatementWindows } from '../../statement-windows/api/statement-windows-api'
import {
  ClosingDayDialog,
  type ClosingDayDialogWindow,
} from '../../statement-windows/components/ClosingDayDialog'
import {
  closingDateOf,
  closingDayLabel,
  scheduledChangeLabel,
} from '../../statement-windows/statement-windows'
import { formatCnpj } from '../../statements/monthly-closing'
import { Combobox } from '../../../components/common/Combobox'
import { notify } from '../../../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { queryKeys } from '../../../lib/query/query-keys'

/** O valor do picker para "Não definido" — `billingCompanyId: null` na API. */
const NO_BILLING_COMPANY = '__none__'

interface PartnerClosingCardProps {
  establishment: Establishment
}

/**
 * Dia de fechamento e CNPJ faturado do parceiro (PP-68).
 *
 * O dia VIGENTE só vem de `/statement-windows` — em `/establishments`,
 * `statementClosingDay` é o configurado, que durante uma troca agendada já é
 * o novo. Quem tem `canManageStatementWindows` lê a janela do parceiro (busca
 * pelo CNPJ, único); sem a flag a tela mostra o que o cadastro sabe.
 */
export function PartnerClosingCard({ establishment }: PartnerClosingCardProps) {
  const queryClient = useQueryClient()
  const { hasPermission } = usePermission()
  const canManageWindows = hasPermission('canManageStatementWindows')
  const [editingDay, setEditingDay] = useState(false)
  const [billingDraft, setBillingDraft] = useState<string | null>(null)
  const isEditingBilling = billingDraft !== null

  const windowParams = { search: establishment.document, limit: 10 }
  const windowQuery = useQuery({
    queryKey: queryKeys.statementWindows.list(windowParams),
    queryFn: () => listStatementWindows(windowParams),
    enabled: canManageWindows,
    select: (page) => page.items.find((w) => w.establishmentId === establishment.id) ?? null,
  })
  const closingWindow = windowQuery.data ?? null

  const dialogWindow: ClosingDayDialogWindow | null = closingWindow
    ? closingWindow
    : // Sem troca agendada, o configurado É o vigente — dá para abrir o modal
      // mesmo antes (ou sem) a janela carregar.
      establishment.statementClosingDayEffectiveFrom === null
      ? {
          establishmentId: establishment.id,
          name: establishment.name,
          statementClosingDay: establishment.statementClosingDay,
          pendingClosingDay: null,
          effectiveFrom: null,
        }
      : null

  const companiesQuery = useQuery({
    queryKey: queryKeys.companies.list({ limit: 200 }),
    queryFn: () => listCompanies({ limit: 200 }),
    enabled: isEditingBilling,
  })
  const listedCompanies = companiesQuery.data?.items ?? []
  const currentBilling = establishment.billingCompany
  const companyOptions = [
    { value: NO_BILLING_COMPANY, label: 'Não definido' },
    // A empresa atual pode estar fora da página carregada: sem ela na lista, o
    // campo abriria vazio e pareceria "Não definido".
    ...(currentBilling && !listedCompanies.some((c) => c.id === currentBilling.id)
      ? [
          {
            value: currentBilling.id,
            label: `${currentBilling.name} — ${formatCnpj(currentBilling.document)}`,
          },
        ]
      : []),
    ...listedCompanies.map((company) => ({
      value: company.id,
      label: company.document ? `${company.name} — ${formatCnpj(company.document)}` : company.name,
      hint: company.document ? undefined : 'sem CNPJ no TSE',
      disabled: !company.document,
    })),
  ]

  const billingMutation = useMutation({
    mutationFn: (billingCompanyId: string | null) =>
      updateEstablishment(establishment.id, { billingCompanyId }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.establishments.detail(establishment.id), updated)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.establishments.list() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.statementWindows.all }),
      ])
      setBillingDraft(null)
      notify.success('CNPJ faturado atualizado')
    },
    onError: (err) =>
      notify.error(
        'Falha ao salvar o CNPJ faturado',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            BILLING_COMPANY_WITHOUT_DOCUMENT: 'Esta empresa não tem CNPJ cadastrado no TSE.',
          },
          byStatus: {
            403: 'Seu usuário não tem permissão para editar parceiros.',
            404: 'Parceiro ou empresa não encontrado.',
          },
          fallback: 'Não foi possível salvar o CNPJ faturado. Tente novamente em instantes.',
        }),
      ),
  })

  const currentBillingId = establishment.billingCompany?.id ?? NO_BILLING_COMPANY
  const saveBilling = () => {
    if (billingDraft === null || billingDraft === currentBillingId) {
      setBillingDraft(null)
      return
    }
    billingMutation.mutate(billingDraft === NO_BILLING_COMPANY ? null : billingDraft)
  }

  // Sem a janela, o cadastro só diz o dia CONFIGURADO: com troca agendada ele
  // já é o dia novo, então aparece como agendado, nunca como vigente.
  const configuredSchedule =
    establishment.statementClosingDayEffectiveFrom !== null
      ? scheduledChangeLabel({
          pendingClosingDay: establishment.statementClosingDay,
          effectiveFrom: establishment.statementClosingDayEffectiveFrom,
        })
      : null
  const currentDay = closingWindow
    ? closingDayLabel(closingWindow.statementClosingDay)
    : configuredSchedule === null
      ? closingDayLabel(establishment.statementClosingDay)
      : null
  const schedule = closingWindow ? scheduledChangeLabel(closingWindow) : configuredSchedule

  return (
    <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-text-base">
            Fechamento e faturamento
          </h2>
          <p className="mt-1 text-xs font-medium text-text-muted">
            Quando o extrato do parceiro fecha e contra qual empresa da GAV ele fatura.
          </p>
        </div>
        <Can perform="canManageStatementWindows">
          <Link
            to="/financeiro/janelas"
            className="shrink-0 text-xs font-semibold text-primary hover:underline dark:text-purple-300"
          >
            Ver todas as janelas
          </Link>
        </Can>
      </div>

      <div className="mt-5 space-y-3">
        <InfoRow
          icon={<CalendarClock size={16} />}
          label="Dia de fechamento"
          value={currentDay ?? `Troca agendada: ${schedule}`}
          detail={currentDay && schedule ? `Troca agendada: ${schedule}` : undefined}
          action={
            <Can perform="canManageStatementWindows">
              <button
                type="button"
                onClick={() => setEditingDay(true)}
                disabled={!dialogWindow}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-45 dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:hover:border-primary dark:hover:bg-primary dark:hover:text-white"
              >
                <Pencil size={13} /> Alterar
              </button>
            </Can>
          }
        />
        <InfoRow
          icon={<CalendarDays size={16} />}
          label="Próximo fechamento"
          value={closingDateOf(establishment.nextStatementCloseAt)}
        />

        {isEditingBilling ? (
          <div className="rounded-2xl bg-surface border border-border p-4 space-y-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
              CNPJ faturado
            </p>
            <Combobox
              value={billingDraft}
              onChange={(value) => setBillingDraft(value ?? NO_BILLING_COMPANY)}
              options={companyOptions}
              searchable
              placeholder="Buscar empresa..."
              emptyMessage={
                companiesQuery.isError
                  ? 'Não foi possível carregar as empresas.'
                  : companiesQuery.isPending
                    ? 'Carregando empresas...'
                    : 'Nenhuma empresa encontrada.'
              }
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setBillingDraft(null)}
                disabled={billingMutation.isPending}
                className="flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-text-base"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={saveBilling}
                // Sem a lista, o único item escolhível é "Não definido": salvar
                // apagaria o CNPJ faturado sem o usuário ter visto as opções.
                disabled={billingMutation.isPending || !companiesQuery.isSuccess}
                className="flex-1 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                {billingMutation.isPending ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        ) : (
          <InfoRow
            icon={<Landmark size={16} />}
            label="CNPJ faturado"
            value={
              establishment.billingCompany
                ? `${establishment.billingCompany.name} — ${formatCnpj(establishment.billingCompany.document)}`
                : 'Não definido'
            }
            action={
              // O gate que `PATCH /establishments/{id}` exige, mais o de
              // `GET /companies` (`canViewCompanyStructure`), de onde saem as
              // opções; sem as duas, só leitura. Sem `requirePagana`, de
              // propósito: a API aceita `billingCompanyId` de quem tem recorte de
              // estrutura e recusa (403/404) a empresa fora dele — o mesmo
              // critério de "Empresas clientes" no painel ao lado.
              <Can perform={['canManageMasterData', 'canViewCompanyStructure']} requireAll>
                <button
                  type="button"
                  onClick={() => setBillingDraft(currentBillingId)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:hover:border-primary dark:hover:bg-primary dark:hover:text-white"
                >
                  <Pencil size={13} /> Alterar
                </button>
              </Can>
            }
          />
        )}
      </div>

      {editingDay && dialogWindow && (
        <ClosingDayDialog closingWindow={dialogWindow} onClose={() => setEditingDay(false)} />
      )}
    </div>
  )
}

function InfoRow({
  icon,
  label,
  value,
  detail,
  action,
}: {
  icon: ReactNode
  label: string
  value: string
  detail?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3.5 sm:p-4 min-w-0">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary dark:bg-primary/25 dark:text-purple-200">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">{label}</p>
        <p className="mt-0.5 truncate text-sm font-semibold text-text-base">{value}</p>
        {detail && <p className="mt-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">{detail}</p>}
      </div>
      {action}
    </div>
  )
}
