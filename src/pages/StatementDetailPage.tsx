import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { QuantitativeNote } from '../features/partners/statement-flow/QuantitativeNote'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileCheck,
  FileUp,
  Info,
  Loader2,
  Play,
} from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { MonthYearPicker } from '../components/common/MonthYearPicker'
import { PaginationControl } from '../components/common/PaginationControl'
import { ListToolbar } from '../components/list/ListToolbar'
import { AuditTimeline } from '../features/audit/AuditTimeline'
import { invalidateAuditSoon } from '../features/audit/invalidate-audit'
import { Can } from '../features/auth/components/Can'
import { usePermission } from '../features/auth/hooks/use-permission'
import { getEstablishment } from '../features/establishments/api/establishments-api'
import {
  exportStatement,
  type StatementExportFormat,
  getStatementDetail,
  listStatements,
  transitionStatement,
  transitionStatementsBatch,
} from '../features/statements/api/statements-api'
import {
  describeBatchItemFailure,
  describeBatchRequestRefusal,
} from '../features/statements/batch-transition-error'
import {
  BatchConfirmDialog,
  type ApprovalCandidate,
} from '../features/statements/components/BatchConfirmDialog'
import { StatementInvoicePanel } from '../features/statements/components/StatementInvoicePanel'
import {
  NO_SALES_UNIT_LABEL,
  billingLabel,
  salesUnitLabel,
  sortBySalesUnit,
} from '../features/statements/sales-unit'
import { STATEMENT_ID_PARAM, statementPagePath } from '../features/statements/statement-routes'
import { attachmentAvailability } from '../features/statements/statement-mappers'
import {
  isRejectionReasonSendable,
  normalizeRejectionReason,
} from '../features/statements/rejection-reason'
import { describeStatementTransitionError } from '../features/statements/transition-statement-error'
import {
  STATEMENT_STATUS_LABELS,
  type StatementTransitionAction,
} from '../features/statements/types/statement.types'
import { ConfirmPaymentModal } from '../features/partners/statement-flow/ConfirmPaymentModal'
import { InvoiceStatus } from '../features/partners/statement-flow/InvoiceStatus'
import { detailToMonthlyStatement } from '../features/partners/statement-flow/monthly-statement'
import { RejectStatementModal } from '../features/partners/statement-flow/RejectStatementModal'
import { listVouchers } from '../features/vouchers/api/vouchers-api'
import type { ListVouchersParams } from '../features/vouchers/api/vouchers-api'
import {
  ConsumedVouchersTable,
  type ConsumedVoucherColumn,
} from '../features/vouchers/components/ConsumedVouchersTable'
import { useListState } from '../hooks/use-list-state'
import { ApiError } from '../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { slugifyFilename } from '../lib/download'
import { describeExportRateLimit } from '../lib/errors/exportRateLimit'
import { formatCentsBRL } from '../lib/format'
import {
  FIRST_PERIOD,
  formatPeriodLabel,
  isPeriodWithin,
  latestStatementPeriod,
} from '../lib/period'
import { queryKeys } from '../lib/query/query-keys'

/** A aprovação com senha é gravada sob `MonthlyStatement` (mesmo `entityId`);
 * as transições do descritor, sob `Statement`. As duas numa consulta só (PP-108). */
const STATEMENT_AUDIT_ENTITIES = ['Statement', 'MonthlyStatement'] as const

/** A tradução da recusa de leitura — a frase é da tela, nunca o texto cru do servidor. */
const READ_ERRORS = {
  byCode: {
    ...COMMON_API_ERROR_MESSAGES,
    FORBIDDEN_ESTABLISHMENT: 'Este parceiro está fora do seu vínculo.',
    FORBIDDEN_STRUCTURE: 'Este parceiro está fora da sua estrutura.',
  },
  byStatus: {
    400: 'Parâmetros inválidos.',
    403: 'Seu perfil não tem acesso a este extrato.',
  },
  fallback: 'Não foi possível carregar o extrato.',
} as const

/** Num extrato de um parceiro só, a coluna Parceiro é redundante: tipo e benefício no lugar. */
const VOUCHER_COLUMNS: ConsumedVoucherColumn[] = [
  { id: 'code', label: 'Código' },
  { id: 'issuedAt', label: 'Emissão' },
  { id: 'consumedAt', label: 'Uso' },
  { id: 'beneficiary', label: 'Beneficiário' },
  { id: 'beneficiaryKind', label: 'Tipo' },
  { id: 'benefit', label: 'Benefício' },
]

const CARD_CLASS = 'rounded-2xl border border-border bg-card'

function Amount({ label, cents, strong }: { label: string; cents: number; strong?: boolean }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">{label}</p>
      <p className={`${strong ? 'text-2xl' : 'text-lg'} font-semibold text-text-base`}>
        {formatCentsBRL(cents)}
      </p>
    </div>
  )
}

const TRANSITION_LABELS: Record<StatementTransitionAction, string> = {
  SUBMIT: 'Extrato submetido para análise',
  START_REVIEW: 'Análise iniciada',
  APPROVE: 'Extrato aprovado',
  REJECT: 'Extrato devolvido/rejeitado',
  MARK_PAID: 'Extrato marcado como pago',
}

/**
 * Página de um extrato (PP-428, parte B): `GET /statements` lê por `id`, e a
 * rota desta página — `financeiro/extratos/:establishmentId/:period` — é
 * legível por humanos de propósito, então o `id` é resolvido uma vez aqui
 * (não é um parâmetro da URL).
 *
 * As ações do ciclo (iniciar análise, aprovar, rejeitar, confirmar pagamento)
 * eram só do popover "Gestão da Fatura" da aba Financeiro do parceiro, que
 * saiu dali (PP-428 parte D). Esta página reusa as MESMAS peças
 * (`StatementInvoicePanel`, `BatchConfirmDialog`, `RejectStatementModal`,
 * `ConfirmPaymentModal`) com a MESMA lógica de mutação, só que como conteúdo
 * de página — sem a sobreposição do popover — e sem o controle de "qual
 * linha está aberta": aqui só existe UM extrato, e uma transição que o move
 * de status é só mais um refetch, não um fechamento de popover.
 */
/**
 * Quantos extratos de um parceiro num mês a página pede de uma vez — um por
 * sala (PP-197), e um parceiro atende poucas salas. Folgado de propósito: o
 * que passar disto não aparece entre os irmãos.
 */
const SIBLINGS_LIMIT = 50

export function StatementDetailPage() {
  const { establishmentId = '', period = '' } = useParams<{
    establishmentId: string
    period: string
  }>()
  // Um mês é uma página nova: o seletor troca a rota sem desmontar o
  // componente, e sem a `key` uma busca digitada (ainda no debounce) ou um
  // modal aberto atravessaria para o mês seguinte.
  return (
    <StatementMonthView
      key={`${establishmentId}/${period}`}
      establishmentId={establishmentId}
      period={period}
    />
  )
}

function StatementMonthView({
  establishmentId,
  period,
}: {
  establishmentId: string
  period: string
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  // `?nf=enviar`: o atalho "Enviar NF" das janelas de fechamento (PP-68) abre
  // o envio direto. Sai do endereço assim que o painel trata o pedido, para um
  // recarregar ou um voltar não reabrir o modal.
  const [searchParams, setSearchParams] = useSearchParams()
  const openSendOnMount = searchParams.get('nf') === 'enviar'
  // `?extrato=`: com o extrato por sala (PP-197/PP-198) o mês pode ter vários;
  // este escolhe qual. Sem ele, ou com um id que não é deste mês, abre o
  // primeiro na ordem das salas e lista os outros.
  const requestedId = searchParams.get(STATEMENT_ID_PARAM)
  const clearSendRequest = useCallback(() => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('nf')
        return next
      },
      { replace: true },
    )
  }, [setSearchParams])
  const { canViewMonetaryTotals } = usePermission()

  // O mês UTC pode estar à frente do local: o extrato dele já existe (PP-59).
  const maxPeriod = latestStatementPeriod()
  // Um período fora do formato ou do intervalo do seletor é tratado como mês
  // sem extrato — nunca vira consulta à API (PP-59).
  const validPeriod = isPeriodWithin(period, FIRST_PERIOD, maxPeriod)

  const establishmentQuery = useQuery({
    queryKey: queryKeys.establishments.detail(establishmentId),
    queryFn: () => getEstablishment(establishmentId),
    enabled: Boolean(establishmentId),
  })

  const resolveParams = { establishment: establishmentId, period, limit: SIBLINGS_LIMIT }
  const resolveQuery = useQuery({
    queryKey: queryKeys.statements.list(resolveParams),
    queryFn: () => listStatements(resolveParams),
    enabled: Boolean(establishmentId) && validPeriod,
  })
  const siblings = useMemo(
    () => sortBySalesUnit(resolveQuery.data?.items ?? []),
    [resolveQuery.data],
  )
  const current = siblings.find((s) => s.id === requestedId) ?? siblings[0]
  const statementId = current?.id
  const salesUnitId = current?.salesUnit?.id
  // O extrato sem sala, num mês que tem extratos de sala, não tem como
  // separar os próprios vouchers numa consulta: `GET /vouchers` filtra por
  // sala, mas não por "sem sala". A lista sai com os do parceiro inteiro, e a
  // conferência de soma não é feita — ela acusaria uma divergência que não
  // existe.
  const vouchersMixed = !salesUnitId && siblings.length > 1
  // `?nf=enviar` só abre o envio no extrato PEDIDO. Um `?extrato=` que não
  // está entre os do mês (fora do recorte de quem abre, ou de outro mês) cai
  // no primeiro da lista, e abrir o envio ali mandaria a NF para outra sala.
  const autoSend = openSendOnMount && (requestedId === null || current?.id === requestedId)
  const sendRequestStale = openSendOnMount && resolveQuery.isSuccess && !autoSend
  useEffect(() => {
    if (sendRequestStale) clearSendRequest()
  }, [sendRequestStale, clearSendRequest])

  const detailQuery = useQuery({
    queryKey: queryKeys.statements.detail(statementId ?? ''),
    queryFn: () => getStatementDetail(statementId as string),
    enabled: Boolean(statementId),
  })

  const list = useListState({
    filters: [],
    // Lista dentro de página de detalhe: nada de restaurar busca/página de uma
    // visita anterior — uma busca esquecida esconderia o aviso de divergência.
    persist: false,
    // Ordem cronológica pela data de USO, feita pela própria consulta —
    // reordenar só a página corrente quebraria entre páginas.
    defaultSort: 'consumedAt',
    defaultLimit: 50,
  })

  const voucherParams = useMemo<Record<string, string | number | boolean | string[]>>(
    () => ({
      ...list.queryParams,
      // Da rota, por último: nada na query string sobrescreve parceiro, mês,
      // status nem a ordem por uso (o agrupamento por dia depende dela).
      establishment: establishmentId,
      sort: 'consumedAt',
      period,
      // Os vouchers DESTA sala (PP-198): sem isto, o extrato de uma sala
      // listaria os das outras e a soma nunca bateria com a dele.
      ...(salesUnitId ? { salesUnit: [salesUnitId] } : {}),
      status: 'CONSUMED',
      withTotals: true,
    }),
    [list.queryParams, establishmentId, period, salesUnitId],
  )
  const vouchersQuery = useQuery({
    queryKey: queryKeys.vouchers.list(voucherParams),
    queryFn: () => listVouchers(voucherParams as ListVouchersParams),
    enabled: Boolean(statementId),
  })
  const voucherItems = useMemo(() => vouchersQuery.data?.items ?? [], [vouchersQuery.data])
  const voucherTotals = vouchersQuery.data?.totals

  const [invoiceToConfirm, setInvoiceToConfirm] = useState(false)
  const [approving, setApproving] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [rejectionReasonInput, setRejectionReasonInput] = useState('')
  const [approveRefusal, setApproveRefusal] = useState<string | null>(null)
  const [exporting, setExporting] = useState<StatementExportFormat | null>(null)
  const exportLockRef = useRef(false)

  // A view é por parceiro e mês, e trocar de sala (`?extrato=`) não a remonta:
  // o que é DESTE extrato — o motivo de rejeição digitado, a recusa da
  // aprovação, um modal aberto — zera na troca, senão o motivo escrito para
  // uma sala viria pronto no Rejeitar da outra. Durante o render, como o
  // `selectionKey` do Fechamento: um efeito pintaria a sala nova com o estado
  // da velha antes de zerar.
  const [lastStatementId, setLastStatementId] = useState(statementId)
  if (lastStatementId !== statementId) {
    setLastStatementId(statementId)
    setRejectionReasonInput('')
    setRejecting(false)
    setApproving(false)
    setApproveRefusal(null)
    setInvoiceToConfirm(false)
  }

  const transitionMutation = useMutation({
    mutationFn: ({ action, reason }: { action: StatementTransitionAction; reason?: string }) =>
      transitionStatement(statementId as string, { action, reason }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (updated, variables) => {
      // Pela resposta, não pelo id do render: o PATCH pode voltar depois de o
      // seletor já ter trocado de mês.
      queryClient.setQueryData(queryKeys.statements.detail(updated.id), updated)
      await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
      // A transição grava na auditoria (pela fila): o Histórico relê (PP-108).
      invalidateAuditSoon(queryClient)
      setInvoiceToConfirm(false)
      setRejecting(false)
      setRejectionReasonInput('')
      notify.success(TRANSITION_LABELS[variables.action] ?? 'Status do extrato atualizado')
    },
    onError: async (err, variables) => {
      // A ação entra para o 400 do REJECT falar do limite do motivo (PP-471).
      const { title, description } = describeStatementTransitionError(err, variables.action)
      notify.error(title, description)
      // Transição ilegal (409) ou extrato sumido (404): a página está com
      // dados velhos (outra aba já mudou o status) — refaz a leitura para os
      // botões oferecerem só o que a API aceita agora.
      const isStaleRow =
        err instanceof ApiError &&
        (err.code === 'STATEMENT_ILLEGAL_TRANSITION' || err.status === 404)
      if (!isStaleRow) return
      await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
      setInvoiceToConfirm(false)
      setRejecting(false)
    },
  })

  const approveMutation = useMutation({
    mutationFn: transitionStatementsBatch,
    // O erro é tratado no próprio catch abaixo; sem a flag, o default do
    // MutationCache mostraria um segundo toast por cima.
    meta: { skipGlobalErrorToast: true },
  })

  const statement = detailQuery.data ? detailToMonthlyStatement(detailQuery.data) : null

  const searching = Boolean(list.queryParams.search)
  const detail = detailQuery.data
  const billing = detail ? billingLabel(detail) : null
  // A soma dos vouchers do mês é a parcela de CONSUMO (`consumedTotalCents`):
  // as exceções aprovadas não são vouchers, então comparar com `totalDueCents`
  // reprovaria um extrato correto que tenha exceção. Sem busca as duas têm de
  // bater; quando não batem (uma correção posterior ao fechamento), a página
  // declara em vez de escolher.
  //
  // Só com o mês fechado: num extrato OPEN a parcela ainda não está
  // congelada (é projeção alimentada por eventos), e o aviso de "números
  // parciais" já cobre esse caso. E só com `canViewMonetaryTotals`: o aviso
  // cita os dois valores.
  const divergence =
    canViewMonetaryTotals &&
    !searching &&
    !vouchersMixed &&
    detail !== undefined &&
    detail.status !== 'OPEN' &&
    // As duas leituras assentadas: um cache antigo de uma delas, no meio do
    // refetch, acusaria uma divergência que não existe.
    !vouchersQuery.isFetching &&
    !detailQuery.isFetching &&
    !vouchersQuery.isError &&
    !detailQuery.isError &&
    voucherTotals?.sumCents !== undefined &&
    voucherTotals.sumCents !== detail.consumedTotalCents
      ? { vouchersCents: voucherTotals.sumCents, consumedCents: detail.consumedTotalCents }
      : null

  // Erro só derruba a lista quando não há lista: um refetch de fundo que
  // falha mantém as linhas já carregadas.
  const vouchersErrorMessage =
    vouchersQuery.isError && vouchersQuery.data === undefined
      ? describeApiError(vouchersQuery.error, {
          byStatus: { 403: 'Seu perfil não tem acesso aos vouchers deste extrato.' },
          byCode: { ...COMMON_API_ERROR_MESSAGES },
          fallback: 'Não foi possível carregar os vouchers do mês.',
        })
      : null

  const toApprovalCandidate = (): ApprovalCandidate => ({
    id: statementId as string,
    establishmentName: establishmentQuery.data?.name ?? statementId ?? '',
    totalDueCents: statement?.invoiceAmountCents ?? 0,
    billedTo: statement?.billedTo,
    hasAttachment: statement?.hasAttachment,
    establishmentId,
    salesUnit: detail?.salesUnit,
  })

  /**
   * A aprovação unitária passa pela MESMA rota de lote do fechamento mensal
   * (`POST /statements/transitions`, PP-70), com um id só — garante que esta
   * página e a tela de fechamento em lote nunca divergem na exigência de
   * senha e checklist para aprovar.
   */
  const runApprove = async (extra: { password?: string }) => {
    if (!statementId) return
    setApproveRefusal(null)
    try {
      const result = await approveMutation.mutateAsync({
        statementIds: [statementId],
        action: 'APPROVE',
        password: extra.password,
      })
      const [item] = result.items
      setApproving(false)
      if (item?.outcome === 'REFUSED') {
        // `'page'`: o pedido levou só este extrato, não há "demais" (PP-22), e
        // a recusa é lida na página do extrato, não numa lista (PP-104 AC7).
        notify.error('Extrato não aprovado', describeBatchItemFailure(item, 'page'))
      } else if (item?.outcome === 'APPLIED') {
        notify.success('Extrato aprovado')
      } else {
        // Uma resposta sem o item não confirma a aprovação (PP-22) — a mesma
        // regra do menu da linha do Fechamento.
        notify.error(
          'Extrato não aprovado',
          'A resposta não confirmou a aprovação deste extrato. Confira o status na página.',
        )
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
      invalidateAuditSoon(queryClient)
    } catch (err) {
      const described = describeBatchRequestRefusal(err, 'APPROVE', 'page')
      // A recusa de senha mantém o modal ABERTO — fechá-lo obrigaria a
      // refazer a conferência inteira por um erro de digitação.
      if (described.password) {
        setApproveRefusal(described.description)
      } else {
        setApproving(false)
        notify.error(described.title, described.description)
      }
    }
  }

  const handleConfirmPayment = () => {
    transitionMutation.mutate({ action: 'MARK_PAID' })
  }

  // O parceiro vem primeiro: sem ele (id errado, sem acesso) a busca do extrato
  // volta vazia, e "sem movimento neste mês" afirmaria algo falso sobre um
  // parceiro que não existe.
  // Só sem dado: um refetch de fundo que falha com o parceiro já carregado
  // não derruba a página inteira.
  const readError =
    establishmentQuery.isError && establishmentQuery.data === undefined
      ? describeApiError(establishmentQuery.error, {
          byStatus: {
            403: 'Seu perfil não tem acesso a este parceiro.',
            404: 'Parceiro não encontrado.',
          },
          byCode: { ...COMMON_API_ERROR_MESSAGES },
          fallback: 'Não foi possível carregar o parceiro.',
        })
      : resolveQuery.isError && resolveQuery.data === undefined
        ? describeApiError(resolveQuery.error, READ_ERRORS)
        : detailQuery.isError && detailQuery.data === undefined
          ? describeApiError(detailQuery.error, READ_ERRORS)
          : null
  const retryRead = () => {
    // Cada releitura com a MESMA condição do seu `enabled`: `refetch()` a
    // ignora, e a consulta do detalhe sem id (ou a do extrato de um período
    // inválido) seria um pedido ruim.
    if (establishmentQuery.isError) void establishmentQuery.refetch()
    if (resolveQuery.isError) void resolveQuery.refetch()
    if (statementId) void detailQuery.refetch()
  }

  // PP-283: o MESMO `statementId` que alimenta cabeçalho e rodapé. O nome de
  // fallback segue o formato do servidor (`extrato-<slug>-<AAAA-MM>.<fmt>`);
  // quando a API expõe o `Content-Disposition`, o nome dela prevalece.
  const handleExport = async (format: StatementExportFormat) => {
    // Trava síncrona: o `exporting` do render só bloqueia depois do re-render,
    // e duas ativações no mesmo quadro gastariam duas vezes o limite de export.
    if (exportLockRef.current || !statementId) return
    exportLockRef.current = true
    setExporting(format)
    try {
      // O nome vem da API (`Content-Disposition`, exposto no CORS desde a
      // release PP-26); este é só o fallback, genérico se o parceiro ainda
      // não carregou ou não pôde ser lido.
      const slug = slugifyFilename(establishmentQuery.data?.name ?? '')
      await exportStatement(statementId, format, `extrato-${slug}-${period}.${format}`)
      notify.success(
        'Download concluído',
        `Extrato em ${format === 'pdf' ? 'PDF' : 'Excel'} gerado.`,
      )
    } catch (err) {
      notify.error(
        'Erro no download',
        describeApiError(err, {
          byCode: { ...COMMON_API_ERROR_MESSAGES },
          byStatus: {
            403: 'Seu perfil não tem acesso ao download do extrato.',
            404: 'Extrato não encontrado.',
            429: describeExportRateLimit(err),
          },
          fallback: 'Não foi possível baixar o extrato.',
        }),
      )
    } finally {
      exportLockRef.current = false
      setExporting(null)
    }
  }

  // Só depois do parceiro resolvido: antes disso um 404/403 ainda pode chegar,
  // e "sem movimento" seria uma afirmação falsa (veja `readError`).
  const notFound =
    establishmentQuery.data !== undefined &&
    (!validPeriod || (resolveQuery.isSuccess && resolveQuery.data.items.length === 0))

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <header className="flex flex-col gap-4">
        <Link
          to="/financeiro"
          className="inline-flex w-fit items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted hover:text-primary transition-colors"
        >
          <ArrowLeft size={16} />
          Voltar para o financeiro
        </Link>
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tighter text-text-base">
              Extrato{establishmentQuery.data ? ` — ${establishmentQuery.data.name}` : ''}
            </h1>
            <p className="text-sm md:text-base text-text-muted font-medium mt-1">
              Competência {validPeriod ? formatPeriodLabel(period) : 'inválida'}
            </p>
            {/* A sala e o CNPJ contra o qual a nota sai (PP-198). Ausentes numa
                API anterior ao PP-197, que não manda nenhum dos dois. */}
            {detail && (detail.salesUnit !== undefined || billing) && (
              <dl data-slot="statement-billing" className="mt-3 flex flex-col gap-1 text-sm">
                {detail.salesUnit !== undefined && (
                  <div className="flex gap-1.5">
                    <dt className="font-bold text-text-muted">Sala:</dt>
                    <dd className="font-semibold text-text-base">{salesUnitLabel(detail)}</dd>
                  </div>
                )}
                {billing && (
                  <div className="flex gap-1.5">
                    <dt className="font-bold text-text-muted">Faturar contra:</dt>
                    <dd className="font-semibold text-text-base">{billing}</dd>
                  </div>
                )}
              </dl>
            )}
            {siblings.length > 1 && (
              <nav
                data-slot="statement-siblings"
                aria-label="Outros extratos deste mês"
                className="mt-3 flex flex-col gap-2"
              >
                <p className="text-sm font-bold text-text-muted">
                  Este parceiro tem {siblings.length} extratos neste mês, um por sala.
                </p>
                <ul className="flex flex-wrap gap-2">
                  {siblings.map((s) => {
                    const isCurrent = s.id === statementId
                    return (
                      <li key={s.id}>
                        <Link
                          to={statementPagePath(establishmentId, period, s.id)}
                          aria-current={isCurrent ? 'page' : undefined}
                          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            isCurrent
                              ? 'border-primary/40 bg-primary/10 text-primary dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100'
                              : 'border-border bg-surface text-text-base hover:border-primary hover:text-primary'
                          }`}
                        >
                          {s.salesUnit?.name ?? NO_SALES_UNIT_LABEL}
                          <span className="font-bold text-text-muted">
                            {STATEMENT_STATUS_LABELS[s.status]}
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </nav>
            )}
          </div>
          <div className="flex flex-col gap-3 lg:items-end">
            <MonthYearPicker
              value={validPeriod ? period : maxPeriod}
              max={maxPeriod}
              onChange={(next) => navigate(`/financeiro/extratos/${establishmentId}/${next}`)}
            />
            {!readError && !notFound && statement && (
              <Can perform={['canViewPartnerStatementPage', 'canReviewStatements']}>
                <div data-slot="statement-export" className="flex flex-col gap-2 lg:items-end">
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['pdf', 'Baixar PDF'],
                        ['xlsx', 'Baixar Excel'],
                      ] as const
                    ).map(([format, label]) => (
                      <button
                        key={format}
                        type="button"
                        onClick={() => void handleExport(format)}
                        disabled={exporting !== null}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-text-base hover:border-primary hover:text-primary transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {exporting === format ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <Download size={15} />
                        )}
                        {exporting === format ? 'Gerando...' : label}
                      </button>
                    ))}
                  </div>
                  {detail?.status === 'OPEN' && (
                    <p
                      data-slot="export-partial-notice"
                      className="text-xs font-bold text-text-muted"
                    >
                      O mês ainda não fechou; o arquivo é parcial.
                    </p>
                  )}
                </div>
              </Can>
            )}
          </div>
        </div>
      </header>

      {readError && (
        <div
          role="alert"
          className="rounded-2xl border border-border bg-card p-10 text-center"
        >
          <p className="text-sm font-semibold text-red-500">{readError}</p>
          <button
            type="button"
            onClick={retryRead}
            className="mt-3 text-sm font-semibold text-primary cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {!readError && notFound && (
        <div data-slot="statement-empty" className={`${CARD_CLASS} p-10 text-center`}>
          <p className="text-lg font-semibold text-text-base">Sem movimento neste mês</p>
          <p className="mt-1 text-sm text-text-muted font-medium">
            Este parceiro não tem extrato em{' '}
            {validPeriod ? formatPeriodLabel(period) : 'período válido'}. Escolha outro mês acima.
          </p>
        </div>
      )}

      {!readError && !notFound && (resolveQuery.isPending || detailQuery.isPending) && (
        <div className="h-64 rounded-2xl bg-border/60 animate-pulse" />
      )}

      {!readError && !notFound && statement && detail?.status === 'OPEN' && (
        <p
          data-slot="partial-notice"
          className="flex gap-2 rounded-2xl border border-amber-400/60 bg-amber-400/10 p-4 text-sm font-semibold text-text-base"
        >
          <Info size={18} className="shrink-0 text-amber-500" aria-hidden="true" />O mês ainda não
          fechou: os números abaixo são parciais.
        </p>
      )}

      {!readError && !notFound && statement && (
        <div className="rounded-2xl border border-border bg-card p-5 md:p-7 flex flex-col gap-5 max-w-3xl">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-border">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-primary bg-primary/10 px-2.5 py-1 rounded-lg">
                  {statement.invoiceCode}
                </span>
                <InvoiceStatus status={statement.status} />
              </div>
              <h2 className="text-xl font-semibold tracking-tighter text-text-base mt-2">
                Extrato de {statement.month}
              </h2>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted mb-3">
              Progresso do extrato
            </p>
            <div className="grid grid-cols-4 gap-2">
              {[
                {
                  label: 'Nota Fiscal',
                  icon: <FileUp size={15} />,
                  active:
                    !!statement.attachment &&
                    attachmentAvailability(statement.attachment) === 'PRESENT',
                },
                {
                  label: 'Submetido',
                  icon: <Clock size={15} />,
                  active: ['SUBMITTED', 'IN_REVIEW', 'APPROVED', 'PAID'].includes(statement.status),
                },
                {
                  label: 'Aprovado',
                  icon: <FileCheck size={15} />,
                  active: statement.status === 'APPROVED' || statement.status === 'PAID',
                },
                {
                  label: 'Pago',
                  icon: <CheckCircle2 size={15} />,
                  active: statement.status === 'PAID',
                },
              ].map((step, idx) => (
                <div key={idx} className="flex flex-col items-center text-center gap-1.5">
                  <div
                    className={`size-9 rounded-xl flex items-center justify-center transition-all ${
                      step.active
                        ? 'bg-primary text-white shadow-primary/20 scale-105'
                        : 'bg-surface border border-border text-text-muted'
                    }`}
                  >
                    {step.icon}
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-tight ${step.active ? 'text-text-base' : 'text-text-muted'}`}
                  >
                    {step.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-surface border border-border p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                Brindes consumidos
              </p>
              <p className="text-lg font-semibold text-text-base mt-0.5">
                {statement.consumedGifts.toLocaleString('pt-BR')}
                {/* PP-25: os quantitativos à parte, como no Fechamento e no Financeiro. */}
                <QuantitativeNote count={statement.quantitativeCount} />
              </p>
            </div>
            {canViewMonetaryTotals && (
              <div className="rounded-2xl bg-surface border border-border p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                  Valor a repassar
                </p>
                <p className="text-lg font-semibold text-primary mt-0.5">
                  {formatCentsBRL(statement.invoiceAmountCents)}
                </p>
              </div>
            )}
          </div>

          {canViewMonetaryTotals && detail && (
            <div
              data-slot="amount-breakdown"
              className="flex flex-wrap items-end gap-5 rounded-2xl bg-surface border border-border p-3.5"
            >
              <Amount label="Total devido" cents={detail.totalDueCents} strong />
              <span className="text-lg font-semibold text-text-muted" aria-hidden="true">
                =
              </span>
              <Amount label="Consumo" cents={detail.consumedTotalCents} />
              <span className="text-lg font-semibold text-text-muted" aria-hidden="true">
                +
              </span>
              <Amount label="Exceções aprovadas" cents={detail.exceptionsTotalCents} />
            </div>
          )}

          {statement.rejectionReason && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/20 p-3.5">
              <p className="text-xs font-semibold uppercase text-red-500 flex items-center gap-1.5">
                <Ban size={14} /> Devolvido para correção
              </p>
              <p className="text-xs font-medium text-red-600 dark:text-red-400 mt-1">
                {statement.rejectionReason}
              </p>
            </div>
          )}

          <StatementInvoicePanel
            // Um painel por extrato: o modo e o arquivo escolhido não passam
            // de uma sala para a outra.
            key={statement.id}
            statement={{
              id: statement.id,
              status: statement.status,
              attachment: statement.attachment ?? null,
            }}
            establishmentName={establishmentQuery.data?.name}
            period={statement.period}
            openSendOnMount={autoSend}
            onAutoSendHandled={clearSendRequest}
            onChanged={(detail) =>
              queryClient.setQueryData(queryKeys.statements.detail(statement.id), detail)
            }
          />

          <div className="pt-5 border-t border-border flex flex-wrap gap-2.5">
            {statement.status === 'SUBMITTED' && (
              <Can requirement="canReviewStatements">
                <button
                  type="button"
                  disabled={transitionMutation.isPending}
                  onClick={() => transitionMutation.mutate({ action: 'START_REVIEW' })}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold uppercase text-white hover:bg-primary-hover transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Play size={15} /> Iniciar análise da GAV
                </button>
              </Can>
            )}

            {statement.status === 'IN_REVIEW' && (
              <Can requirement="canReviewStatements">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 w-full">
                  <button
                    type="button"
                    disabled={transitionMutation.isPending}
                    onClick={() => {
                      setApproveRefusal(null)
                      setApproving(true)
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-xs font-semibold uppercase text-white hover:bg-green-700 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Check size={15} /> Aprovar extrato
                  </button>
                  <button
                    type="button"
                    disabled={transitionMutation.isPending}
                    onClick={() => setRejecting(true)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-semibold uppercase text-white hover:bg-red-700 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Ban size={15} /> Rejeitar extrato
                  </button>
                </div>
              </Can>
            )}

            {statement.status === 'APPROVED' && (
              <Can requirement="canReviewStatements">
                <button
                  type="button"
                  onClick={() => setInvoiceToConfirm(true)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-xs font-semibold uppercase text-white hover:bg-green-700 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Check size={15} /> Confirmar pagamento
                </button>
              </Can>
            )}
          </div>
        </div>
      )}

      {!readError && !notFound && statement && (
        <>
          {divergence && (
            <p
              data-slot="total-divergence"
              role="status"
              className="flex gap-2 rounded-2xl border border-red-400/60 bg-red-400/10 p-4 text-sm font-bold text-text-base"
            >
              <AlertTriangle size={18} className="shrink-0 text-red-500" aria-hidden="true" />A soma
              dos vouchers do mês ({formatCentsBRL(divergence.vouchersCents)}) difere da parcela de
              consumo registrada no extrato ({formatCentsBRL(divergence.consumedCents)}).
            </p>
          )}

          <section data-slot="month-vouchers" className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold tracking-tighter text-text-base">Vouchers do mês</h2>
            {vouchersMixed && (
              <p data-slot="vouchers-mixed" className="text-sm font-medium text-text-muted">
                Este extrato não tem sala: a lista mostra os vouchers do parceiro no mês, de todas
                as salas.
              </p>
            )}
            <ListToolbar list={list} searchPlaceholder="Pesquisar por código ou beneficiário..." />

            <div className={`overflow-hidden ${CARD_CLASS}`}>
              {vouchersErrorMessage ? (
                <div className="p-10 text-center">
                  <p className="text-sm font-bold text-red-500">{vouchersErrorMessage}</p>
                  <button
                    type="button"
                    onClick={() => void vouchersQuery.refetch()}
                    className="mt-3 text-sm font-semibold text-primary cursor-pointer"
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : (
                <>
                  <ConsumedVouchersTable
                    items={voucherItems}
                    totals={voucherTotals}
                    offset={vouchersQuery.data?.offset ?? 0}
                    total={vouchersQuery.data?.total ?? voucherItems.length}
                    isPending={vouchersQuery.isPending}
                    columns={VOUCHER_COLUMNS}
                    showValues={canViewMonetaryTotals}
                    emptyMessage={
                      searching
                        ? 'Nenhum voucher do mês com essa busca.'
                        : 'Nenhum voucher consumido neste mês.'
                    }
                    totalLabel={searching ? 'Total da busca' : 'Total do mês'}
                  />
                  <PaginationControl
                    total={vouchersQuery.data?.total ?? 0}
                    page={list.page}
                    limit={list.limit}
                    onPageChange={list.setPage}
                    onLimitChange={list.setLimit}
                  />
                </>
              )}
            </div>
          </section>

          <Can requirement="canViewAudit">
            <section data-slot="statement-audit" className={`${CARD_CLASS} p-6`}>
              <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-text-muted">
                Histórico de auditoria
              </h2>
              <AuditTimeline entity={STATEMENT_AUDIT_ENTITIES} entityId={statement.id} />
            </section>
          </Can>
        </>
      )}

      {invoiceToConfirm && statement && (
        <ConfirmPaymentModal
          statement={statement}
          establishmentName={establishmentQuery.data?.name ?? ''}
          isPending={transitionMutation.isPending}
          onClose={() => setInvoiceToConfirm(false)}
          onConfirm={handleConfirmPayment}
        />
      )}

      {approving && statement && (
        <BatchConfirmDialog
          action="APPROVE"
          statements={[toApprovalCandidate()]}
          refusal={approveRefusal}
          submitting={approveMutation.isPending}
          onCancel={() => {
            setApproving(false)
            setApproveRefusal(null)
          }}
          onConfirm={(extra) => void runApprove(extra)}
        />
      )}

      {rejecting && (
        <RejectStatementModal
          reason={rejectionReasonInput}
          isPending={transitionMutation.isPending}
          onReasonChange={setRejectionReasonInput}
          onClose={() => setRejecting(false)}
          onConfirm={() => {
            // PP-471: o mesmo corte e o mesmo limite que a API aplica.
            if (isRejectionReasonSendable(rejectionReasonInput)) {
              transitionMutation.mutate({
                action: 'REJECT',
                reason: normalizeRejectionReason(rejectionReasonInput),
              })
            }
          }}
        />
      )}
    </div>
  )
}
