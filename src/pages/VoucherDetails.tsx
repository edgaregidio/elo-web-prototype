import { useEffect, useId, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Ban,
  Building2,
  CalendarDays,
  Check,
  Clock,
  Copy,
  FileText,
  Gift,
  Mail,
  Printer,
  Ticket,
  User as UserIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { notify } from '../components/@core/CustomToast'
import { PARTNERS_READ } from '../components/@core/nav-items'
import { InfoRow } from '../components/detail/InfoRow'
import { MiniMetric } from '../components/detail/MiniMetric'
import { StatusBadge } from '../components/list/StatusBadge'
import { usePermission } from '../features/auth/hooks/use-permission'
import { BENEFICIARY_KIND_LABELS } from '../features/beneficiaries/types/beneficiary.types'
import { valueOptionsOf } from '../features/benefits/value-options'
import { partnerBasePath } from '../features/partners/partner-paths'
import {
  getVoucher,
  getVoucherNotifications,
  getVoucherTimeline,
  getVoucherTse,
  getVoucherValidations,
} from '../features/vouchers/api/vouchers-api'
import {
  useOptionalSection,
  type OptionalSection,
} from '../features/vouchers/hooks/use-optional-section'
import { VoucherNotificationsTable } from '../features/vouchers/components/VoucherNotificationsTable'
import { VoucherCode } from '../features/vouchers/components/VoucherCode'
import { VoucherValidationsTable } from '../features/vouchers/components/VoucherValidationsTable'
import { VoucherTimeline } from '../features/vouchers/components/VoucherTimeline'
import { VoucherTseCard } from '../features/vouchers/components/VoucherTseCard'
import { SendVoucherEmailModal } from '../features/vouchers/components/SendVoucherEmailModal'
import { CancelVoucherModal } from '../features/vouchers/components/CancelVoucherModal'
import { ValueHiddenBadge } from '../features/vouchers/components/ValueHiddenBadge'
import { VoucherValue } from '../features/vouchers/components/VoucherValue'
import { useScheduledInvalidation } from '../features/vouchers/hooks/use-scheduled-invalidation'
import {
  describeActor,
  describeConsumptionMethod,
  isSuperseded,
  isTseBaixa,
} from '../features/vouchers/timeline-labels'
import { downloadVoucherTicket } from '../features/vouchers/download-voucher-ticket'
import {
  VOUCHER_CANCEL_REASON_LABELS,
  VOUCHER_ORIGIN_LABELS,
  VOUCHER_IN_USE_MESSAGE,
  VOUCHER_STATUS_BADGE,
  isActionableStatus,
  isRenderableStatus,
} from '../features/vouchers/voucher-status'
import type { TimelineItem } from '../features/vouchers/types/voucher.types'
import { ApiError } from '../lib/api/api-error'
import {
  formatPartnerVoucherValue,
  formatVoucherValue,
  isQuantitativeVoucher,
} from '../features/vouchers/voucher-value'
import { formatCentsBRL, formatDate, formatDateTime } from '../lib/format'
import { formatDateTimeSaoPaulo } from '../features/partner/today/day-bounds'
import { queryKeys } from '../lib/query/query-keys'

export function DetailCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
      <h2 className="text-lg font-semibold tracking-tight text-text-base">{title}</h2>
      <div className="mt-4 space-y-3">{children}</div>
    </div>
  )
}

/** Cartão de uma seção opcional: 403/404 some, erro avisa com "Tentar novamente". */
function OptionalCard<T>({
  title,
  section,
  children,
}: {
  title: string
  section: OptionalSection<T>
  children: (data: T) => ReactNode
}) {
  if (section.status === 'hidden') return null
  if (section.status === 'loading') {
    return (
      <DetailCard title={title}>
        <p className="text-sm font-medium text-text-muted">Carregando...</p>
      </DetailCard>
    )
  }
  if (section.status === 'error') {
    return (
      <DetailCard title={title}>
        <p className="text-sm font-bold text-red-500">Não foi possível carregar esta seção.</p>
        <button
          type="button"
          onClick={section.retry}
          className="text-sm font-semibold text-primary cursor-pointer"
        >
          Tentar novamente
        </button>
      </DetailCard>
    )
  }
  return <DetailCard title={title}>{children(section.data)}</DetailCard>
}

const latest = (items: TimelineItem[]): TimelineItem | undefined =>
  [...items].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0]

/** Recargas de "Envios" depois de um reenvio (ms após o 202). */
const NOTIFICATIONS_RECHECK_MS = [4000, 12000] as const

/**
 * O item da linha do tempo que descreve o consumo VIGENTE (operador, método,
 * conexão). Não é simplesmente o CONSUMED mais recente: numa reatribuição
 * (ADR-0011) a timeline traz dois CONSUMED, e a API marca o deslocado com
 * `superseded: true` (o vencedor costuma ser o MAIS ANTIGO, uma leitura
 * offline anterior no aparelho). Ordem:
 *  1. o CONSUMED não substituído (havendo mais de um — não deveria —, o de
 *     maior occurredAt);
 *  2. senão, o CONSUMPTION_REATTRIBUTED mais recente, que carrega operador,
 *     método e conexão de quem passou a ser o consumidor. A API fixa o
 *     vigente mesmo numa lista truncada; ele só falta numa linha legada (sem
 *     `consumingEventId`) cuja validação ficou fora da janela, ou numa API
 *     anterior a essa regra;
 *  3. senão, nenhum: um CONSUMED substituído NUNCA é o vigente. A linha do
 *     tempo o rotula "Consumo substituído"; mostrar o operador dele no cartão
 *     seria contradizê-la. Sem item, o cartão cai na ausência explícita
 *     (`consumptionUnrecorded`), com a nota de lista parcial.
 * Item sem o campo (API anterior a ele) conta como não substituído
 * (`isSuperseded`), que é o comportamento de antes.
 */
function currentConsumption(events: TimelineItem[]): TimelineItem | undefined {
  return (
    latest(events.filter((e) => e.kind === 'CONSUMED' && !isSuperseded(e))) ??
    latest(events.filter((e) => e.kind === 'CONSUMPTION_REATTRIBUTED'))
  )
}

interface VoucherDetailsProps {
  /**
   * `/parceiro/vouchers/:id` (PP-543): o detalhe no escopo do estabelecimento da
   * sessão. Esconde o que é da GAV (bloco de estabelecimento, trilha para
   * `/vouchers`, reenvio de e-mail), não pede Envios sem `canIssueVouchers` nem
   * TSE sem `canViewAudit`, e oferece o comprovante impresso do voucher consumido.
   */
  partnerScope?: boolean
}

/** Para onde "Voltar" leva no escopo do parceiro: a origem em `location.state.from`, senão "Hoje". */
function partnerBackTarget(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  return typeof from === 'string' && from.startsWith('/parceiro/') ? from : '/parceiro/hoje'
}

export function VoucherDetails({ partnerScope = false }: VoucherDetailsProps = {}) {
  const params = useParams<{ idOrCode: string; id: string }>()
  const idOrCode = params.idOrCode ?? params.id ?? ''
  const location = useLocation()
  const backTo = partnerScope ? partnerBackTarget(location.state) : '/vouchers'
  const { hasPermission, can } = usePermission()
  const canIssue = hasPermission('canIssueVouchers')
  const canCancel = hasPermission('canCancelVouchers')
  // Sem a permissão a API responderia 403: no escopo do parceiro nem se pergunta.
  const canSeeNotifications = !partnerScope || canIssue
  const canSeeTse = !partnerScope || hasPermission('canViewAudit')
  // `/parceiros/:partnerId` exige PARTNERS_READ (routes.tsx); sem essa
  // permissão o link levaria a um redirect silencioso para "/"
  // (RequirePermission → <Navigate to="/" replace/>), mesmo padrão que
  // GlobalSearch.tsx já segue para não oferecer um link morto.
  const canViewPartner = can(PARTNERS_READ)
  // O modal é de UMA abertura: `{ id, nonce }`, com nonce novo a cada
  // abertura — o nonce é a `key`, então cada abertura é uma instância nova
  // (formulário vazio, mutation própria). Uma instância fechada antes do 202
  // não chama `onClose` (o fechamento é callback do `mutate`, que o TanStack
  // Query v5 só roda com a instância montada). Trocar de
  // voucher com o componente reaproveitado ZERA o estado (ajuste durante o
  // render, comparando com o `idOrCode` anterior, sem efeito): A→B→A não
  // reabre o modal sozinho.
  const [emailModal, setEmailModal] = useState<{ id: string; nonce: number } | null>(null)
  const [showCancelModal, setShowCancelModal] = useState(false)
  const modalNonce = useRef(0)
  const [modalRoute, setModalRoute] = useState(idOrCode)
  if (modalRoute !== idOrCode) {
    setModalRoute(idOrCode)
    setEmailModal(null)
    setShowCancelModal(false)
  }
  const [copiedTseId, setCopiedTseId] = useState(false)
  const copiedTseIdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const unrecordedNoteId = useId()
  useEffect(() => () => clearTimeout(copiedTseIdTimer.current), [])

  const voucherQuery = useQuery({
    queryKey: queryKeys.vouchers.detail(idOrCode),
    queryFn: () => getVoucher(idOrCode),
    enabled: Boolean(idOrCode),
  })

  const voucherId = voucherQuery.data?.id ?? ''
  // O 202 do reenvio chega antes do registro em "Envios" (gravado pelo
  // worker): duas recargas atrasadas, canceladas ao sair ou trocar de voucher.
  const scheduleInvalidation = useScheduledInvalidation(voucherId)
  const hasVoucher = Boolean(voucherQuery.data)
  const timeline = useOptionalSection(
    queryKeys.vouchers.timeline(voucherId),
    () => getVoucherTimeline(voucherId),
    hasVoucher,
  )
  const notifications = useOptionalSection(
    queryKeys.vouchers.notifications(voucherId),
    () => getVoucherNotifications(voucherId),
    hasVoucher && canSeeNotifications,
  )
  const validations = useOptionalSection(
    queryKeys.vouchers.validations(voucherId),
    () => getVoucherValidations(voucherId),
    hasVoucher,
  )
  const tse = useOptionalSection(
    queryKeys.vouchers.tse(voucherId),
    () => getVoucherTse(voucherId),
    hasVoucher && canSeeTse,
  )

  if (voucherQuery.isPending) {
    return <p className="p-10 text-center font-bold text-text-muted">Carregando voucher...</p>
  }
  if (voucherQuery.error instanceof ApiError && voucherQuery.error.status === 404) {
    return (
      <div className="p-10 text-center">
        <p className="font-bold text-text-base">
          {partnerScope ? 'Não encontramos nenhum brinde.' : 'Voucher não encontrado.'}
        </p>
        <p className="mt-1 text-sm text-text-muted">
          Ele não existe ou está fora do escopo do seu acesso.
        </p>
        <Link to={backTo} className="mt-3 inline-block font-semibold text-primary">
          {partnerScope ? 'Voltar' : 'Voltar para vouchers'}
        </Link>
      </div>
    )
  }
  if (voucherQuery.error instanceof ApiError && voucherQuery.error.status === 403) {
    // Repetir a chamada não muda a permissão: sem "Tentar novamente".
    return (
      <div className="p-10 text-center">
        <p className="font-bold text-text-base">Você está sem permissão para ver este voucher.</p>
        <Link to={backTo} className="mt-3 inline-block font-semibold text-primary">
          {partnerScope ? 'Voltar' : 'Voltar para vouchers'}
        </Link>
      </div>
    )
  }
  if (voucherQuery.isError || !voucherQuery.data) {
    return (
      <div className="p-10 text-center">
        <p className="font-bold text-red-500">Não foi possível carregar o voucher.</p>
        <button
          type="button"
          onClick={() => void voucherQuery.refetch()}
          className="mt-3 font-semibold text-primary cursor-pointer"
        >
          Tentar novamente
        </button>
      </div>
    )
  }

  const v = voucherQuery.data
  const badge = VOUCHER_STATUS_BADGE[v.status] ?? { tone: 'slate' as const, label: v.status }
  const options = v.benefit ? valueOptionsOf(v.benefit) : []
  const renderable = isRenderableStatus(v.status)
  // Cancelar segue a regra de ação, não a de ticket (hoje coincidem).
  // A API também recusa ISSUED/AVAILABLE vencido que a varredura ainda não
  // passou para EXPIRED (409 VOUCHER_NOT_ACTIVE).
  // "Agora" é o instante em que o detalhe chegou (render puro): um refetch,
  // como o do 409 do cancelamento, atualiza a referência.
  const expired = Date.parse(v.expiresAt) <= voucherQuery.dataUpdatedAt
  const cancellable = isActionableStatus(v.status) && !expired
  // Operador, método e online/offline vêm da linha do tempo; sem a seção
  // (403/erro/carregando), esses campos não aparecem.
  const events = timeline.status === 'ready' ? timeline.data.items : []
  const issuedEvent = events.find((e) => e.kind === 'ISSUED')
  // A API mantém o ISSUED mesmo numa lista truncada. Faltar nela só acontece
  // com uma API anterior a essa regra (ou um voucher sem o evento de emissão
  // registrado): defensivamente, diz que o evento não veio em vez de sumir com
  // o campo — sem atribuir a falta a uma janela de N eventos.
  const issuedMissing = timeline.status === 'ready' && timeline.data.truncated && !issuedEvent
  const consumedEvent = currentConsumption(events)
  // Consumido pelo STATUS: o brinde espelhado do TSE já baixado nasce
  // CONSUMED direto, sem `consume()`, com `consumedAt`/`consumedPeriod` null.
  const isConsumed = v.status === 'CONSUMED' || Boolean(v.consumedAt)
  const fromTse = v.origin === 'TSE_SYNC'
  // Voucher consumido sem nenhum item de consumo na linha do tempo: o brinde
  // espelhado do TSE já baixado (nenhum consumo foi registrado aqui) ou, numa
  // lista truncada, uma linha legada (sem `consumingEventId`) cujo consumo
  // ficou fora da janela. Operador/Método/Conexão aparecem como ausência
  // explícita, com o porquê.
  const consumptionUnrecorded = timeline.status === 'ready' && !consumedEvent && isConsumed
  // Sem registro de consumo AQUI só o espelhado que nasceu baixado (TSE_SYNC
  // sem `consumedAt`). Com `consumedAt`, o consumo foi registrado (balcão ou
  // `consumeFromTse`) e só faltou na lista — dizer "nenhum consumo" ao lado
  // da data seria contradição, truncada ou não.
  const neverRecordedHere = fromTse && !v.consumedAt
  const truncatedTimeline = timeline.status === 'ready' && timeline.data.truncated
  const consumptionUnrecordedNote = neverRecordedHere
    ? 'Nenhum consumo foi registrado nesta plataforma para este voucher (por exemplo, já baixado no TSE quando chegou aqui).'
    : v.consumedAt || truncatedTimeline
      ? `O registro deste consumo não veio na linha do tempo${truncatedTimeline ? ' (lista parcial)' : ''}.`
      : 'Nenhum consumo foi registrado nesta plataforma para este voucher.'
  // Baixa feita no TSE (`consumeFromTse`, para o espelhado e para o
  // write-through INTERNAL): regra e contrato em `isTseBaixa`. A API manda
  // `offline: false`, que aqui não quer dizer "online".
  const tseBaixa = consumedEvent ? isTseBaixa(consumedEvent) : false
  // Origem que esta Web ainda não conhece aparece crua, não em branco.
  const origin = v.origin ? (VOUCHER_ORIGIN_LABELS[v.origin] ?? v.origin) : '—'
  // A lista do benefício pode ter mudado depois da emissão. Um quantitativo
  // não tem valor a comparar: o carimbo é do voucher, e o benefício pode ter
  // ganho valores depois (o TSE reclassifica) — nada de "R$ 0,00" aqui.
  const quantitative = isQuantitativeVoucher(v)
  const valueOutOfOptions =
    !quantitative && options.length > 0 && !options.includes(v.valueSnapshotCents)
  const isThisVoucherValue = (cents: number) => !quantitative && cents === v.valueSnapshotCents

  const handleCopyTseId = async (tseId: string) => {
    try {
      await navigator.clipboard.writeText(tseId)
      setCopiedTseId(true)
      notify.success('ID copiado!', `O ID do casal no TSE (${tseId}) foi copiado.`)
      clearTimeout(copiedTseIdTimer.current)
      copiedTseIdTimer.current = setTimeout(() => setCopiedTseId(false), 2000)
    } catch {
      notify.error('Erro ao copiar', 'Não foi possível copiar o ID do casal no TSE.')
    }
  }

  const actionClass = (enabled: boolean) =>
    `inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
      enabled
        ? 'border-border bg-surface text-text-base hover:border-primary hover:text-primary cursor-pointer'
        : 'border-border bg-surface text-text-muted opacity-45 cursor-not-allowed'
    }`

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <header className="flex flex-col gap-6 print:hidden">
        {partnerScope && (
          <nav aria-label="Trilha" className="text-xs font-bold text-text-muted print:hidden">
            <Link to="/parceiro" className="hover:text-primary">
              Início
            </Link>
            {' › '}
            <Link to="/parceiro/hoje" className="hover:text-primary">
              Hoje
            </Link>
            {' › '}
            <span className="text-text-base">Voucher</span>
          </nav>
        )}
        <Link
          to={backTo}
          className="inline-flex w-fit items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted hover:text-primary transition-colors print:hidden"
        >
          <ArrowLeft size={16} />
          {partnerScope ? 'Voltar' : 'Voltar para vouchers'}
        </Link>

        <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 md:p-7">
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start gap-4 md:gap-5 min-w-0">
              <div className="flex h-14 w-14 md:h-16 md:w-16 shrink-0 items-center justify-center rounded-2xl bg-primary text-white">
                <Ticket className="w-7 h-7 md:w-8 md:h-8" />
              </div>
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap gap-1.5">
                  <StatusBadge tone={badge.tone} label={badge.label} />
                  {/* PP-25: o selo de referência quantitativa mora no valor
                      (`VoucherValue`, "—" + selo), não repetido aqui. */}
                </div>
                {partnerScope && !v.code ? (
                  // Sem `canConsumeByCode` a API não envia o código: o voucher é
                  // identificado por casal e brinde, não por um "—".
                  <h1 className="text-3xl md:text-4xl font-bold tracking-tighter text-text-base leading-none break-words">
                    {v.beneficiary?.name ??
                      v.beneficiaryName ??
                      v.benefit?.name ??
                      v.benefitName ??
                      'Voucher'}
                  </h1>
                ) : (
                  <VoucherCode
                    as="h1"
                    code={v.code}
                    iconSize={18}
                    className="text-3xl md:text-4xl font-bold tracking-tighter text-text-base leading-none"
                  />
                )}
                <p className="text-sm text-text-muted font-medium mt-3">
                  Valor oficial:{' '}
                  <span className="font-semibold text-text-base">
                    <VoucherValue voucher={v} />
                  </span>
                  {/* Quantitativo não tem valor a ocultar: só o selo dele. */}
                  {v.showsValue === false && !quantitative && (
                    <span className="ml-2 align-middle">
                      <ValueHiddenBadge />
                    </span>
                  )}
                  {' · '}Origem: {origin}
                </p>
              </div>
            </div>

            {(canIssue || (partnerScope && isConsumed)) && (
              <div className="flex flex-wrap gap-2 print:hidden">
                {canIssue && (!partnerScope || renderable) && (
                  <button
                    type="button"
                    disabled={!renderable}
                    onClick={() => void downloadVoucherTicket(v)}
                    title={
                      renderable
                        ? 'Baixar ticket em PDF'
                        : 'PDF disponível somente para status emitido/disponível'
                    }
                    className={actionClass(renderable)}
                  >
                    <FileText size={16} /> Baixar PDF
                  </button>
                )}
                {canIssue && !partnerScope && (
                  <button
                    type="button"
                    disabled={!renderable}
                    onClick={() => {
                      modalNonce.current += 1
                      setEmailModal({ id: v.id, nonce: modalNonce.current })
                    }}
                    title={
                      renderable
                        ? 'Reenviar ticket por e-mail'
                        : 'Apenas vouchers disponíveis/emitidos podem ser enviados'
                    }
                    className={actionClass(renderable)}
                  >
                    <Mail size={16} /> Reenviar e-mail
                  </button>
                )}
                {partnerScope && isConsumed && (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className={actionClass(true)}
                  >
                    <Printer size={16} /> Imprimir comprovante
                  </button>
                )}
              </div>
            )}
            {canCancel && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!cancellable}
                  onClick={() => setShowCancelModal(true)}
                  title={
                    cancellable
                      ? 'Cancelar este voucher'
                      : v.status === 'VALIDATED'
                        ? VOUCHER_IN_USE_MESSAGE
                        : isActionableStatus(v.status) && expired
                          ? 'Voucher vencido: não pode mais ser cancelado.'
                          : 'Apenas vouchers disponíveis/emitidos podem ser cancelados'
                  }
                  className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    cancellable
                      ? 'border-red-500/30 bg-red-500/10 text-red-600 hover:border-red-600 hover:bg-red-600 hover:text-white cursor-pointer dark:text-red-300 dark:hover:bg-red-600 dark:hover:text-white'
                      : 'border-border bg-surface text-text-muted opacity-45 cursor-not-allowed'
                  }`}
                >
                  <Ban size={16} /> Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6 print:hidden">
        <div className="xl:col-span-1 flex flex-col gap-6">
          <DetailCard title="Benefício">
            <InfoRow
              icon={<Gift size={16} />}
              label="Benefício"
              value={v.benefit?.name ?? v.benefitName ?? '—'}
            />
            {!partnerScope && (
              <>
                <InfoRow
                  icon={<Building2 size={16} />}
                  label="Estabelecimento"
                  value={v.establishment?.name ?? v.establishmentName ?? '—'}
                />
                {v.establishment?.id && canViewPartner && (
                  <Link
                    to={partnerBasePath(v.establishment.id)}
                    className="inline-block text-xs font-semibold text-primary hover:underline"
                  >
                    Ver parceiro
                  </Link>
                )}
              </>
            )}
            {options.length > 0 && (
              <div>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                  Valores do benefício
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {options.map((c) => (
                    <MiniMetric
                      key={c}
                      label={isThisVoucherValue(c) ? 'Deste voucher' : 'Opção'}
                      value={formatCentsBRL(c)}
                      highlight={isThisVoucherValue(c)}
                    />
                  ))}
                </div>
                {valueOutOfOptions && (
                  <p className="mt-2 text-[11px] font-medium text-text-muted">
                    Valor do voucher (fora da lista atual): {formatVoucherValue(v)}
                  </p>
                )}
              </div>
            )}
          </DetailCard>

          <DetailCard title="Beneficiário">
            <InfoRow
              icon={<UserIcon size={16} />}
              label="Nome"
              value={v.beneficiary?.name ?? v.beneficiaryName ?? '—'}
            />
            <InfoRow
              icon={<UserIcon size={16} />}
              label="Tipo"
              value={v.beneficiaryKind ? BENEFICIARY_KIND_LABELS[v.beneficiaryKind] : '—'}
            />
            {v.beneficiary?.email && (
              <InfoRow icon={<Mail size={16} />} label="E-mail" value={v.beneficiary.email} />
            )}
            {v.beneficiaryKind === 'COUPLE' && v.beneficiaryTseId && (
              <div className="flex items-center gap-3 rounded-2xl bg-surface border border-border p-4 min-w-0">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    ID do casal no TSE
                  </p>
                  <p className="text-sm font-bold text-text-base truncate mt-1">
                    {v.beneficiaryTseId}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyTseId(v.beneficiaryTseId!)}
                  className={actionClass(true)}
                >
                  {copiedTseId ? (
                    <Check size={16} className="text-green-500" />
                  ) : (
                    <Copy size={16} />
                  )}
                  Copiar
                </button>
              </div>
            )}
          </DetailCard>
        </div>

        <div className="xl:col-span-2 flex flex-col gap-6">
          <DetailCard title="Emissão">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InfoRow icon={<Ticket size={16} />} label="Origem" value={origin} />
              <InfoRow
                icon={<Building2 size={16} />}
                label="Empresa emissora"
                value={v.issuerCompany?.name ?? '—'}
              />
              <InfoRow
                icon={<Building2 size={16} />}
                label="Sala de vendas"
                value={v.salesUnit?.name ?? '—'}
              />
              <InfoRow
                icon={<CalendarDays size={16} />}
                label="Emitido em"
                value={formatDateTime(v.issuedAt)}
              />
              {issuedEvent?.actor && (
                <InfoRow
                  icon={<UserIcon size={16} />}
                  label="Emitido por"
                  value={describeActor(issuedEvent.actor).text}
                />
              )}
              {issuedMissing && (
                <div>
                  <InfoRow icon={<UserIcon size={16} />} label="Emitido por" value="—" />
                  <p className="mt-1 text-[11px] text-text-muted">
                    O evento de emissão não veio na linha do tempo.
                  </p>
                </div>
              )}
              <InfoRow
                icon={<CalendarDays size={16} />}
                label="Validade"
                value={formatDate(v.expiresAt)}
              />
            </div>
            {v.replaces && (
              <p className="text-xs font-semibold text-text-muted">
                Substitui o voucher{' '}
                <Link
                  to={`/vouchers/${v.replaces.id}`}
                  className="font-mono font-semibold text-primary hover:underline"
                >
                  {v.replaces.code}
                </Link>
              </p>
            )}
          </DetailCard>

          {v.cancellation && (
            <DetailCard title="Cancelamento">
              <InfoRow
                icon={<Ban size={16} />}
                label="Motivo"
                value={VOUCHER_CANCEL_REASON_LABELS[v.cancellation.reason] ?? v.cancellation.reason}
              />
              <InfoRow
                icon={<CalendarDays size={16} />}
                label="Cancelado em"
                value={v.cancellation.at ? formatDateTime(v.cancellation.at) : '—'}
              />
              {v.cancellation.justification && (
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    Justificativa
                  </p>
                  <p className="text-sm font-medium text-text-base">
                    {v.cancellation.justification}
                  </p>
                </div>
              )}
              {v.cancellation.replacedBy && (
                <p className="text-xs font-semibold text-text-muted">
                  Substituído pelo voucher{' '}
                  <Link
                    to={`/vouchers/${v.cancellation.replacedBy.id}`}
                    className="font-mono font-semibold text-primary hover:underline"
                  >
                    {v.cancellation.replacedBy.code}
                  </Link>
                </p>
              )}
            </DetailCard>
          )}

          <DetailCard title="Consumo">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InfoRow
                icon={<CalendarDays size={16} />}
                label="Consumido em"
                value={
                  v.consumedAt
                    ? formatDateTime(v.consumedAt)
                    : isConsumed
                      ? 'Não registrado'
                      : 'Ainda não consumido'
                }
              />
              {!partnerScope && (
                <InfoRow
                  icon={<Building2 size={16} />}
                  label="Estabelecimento"
                  value={v.establishment?.name ?? '—'}
                />
              )}
              {/* O período não leva ao extrato: não há rota de extrato por período
                  no router desta Web (spec §4.2 prevê o link). */}
              <InfoRow
                icon={<CalendarDays size={16} />}
                label="Período"
                value={v.consumedPeriod ?? '—'}
              />
              {consumedEvent && (
                <InfoRow
                  icon={<UserIcon size={16} />}
                  label="Operador"
                  value={
                    consumedEvent.actor ? describeActor(consumedEvent.actor).text : 'Não registrado'
                  }
                />
              )}
              {consumedEvent?.method && (
                <InfoRow
                  icon={<Ticket size={16} />}
                  label="Método"
                  value={describeConsumptionMethod(consumedEvent) ?? consumedEvent.method}
                />
              )}
              {consumedEvent && consumedEvent.offline != null && (
                <InfoRow
                  icon={<Clock size={16} />}
                  label="Conexão"
                  value={
                    tseBaixa
                      ? 'Não se aplica (baixa no TSE)'
                      : consumedEvent.offline
                        ? 'Offline'
                        : 'Online'
                  }
                />
              )}
              {consumptionUnrecorded && (
                <>
                  <InfoRow
                    icon={<UserIcon size={16} />}
                    label="Operador"
                    value="Não registrado"
                    describedBy={unrecordedNoteId}
                  />
                  <InfoRow
                    icon={<Ticket size={16} />}
                    label="Método"
                    value="Não registrado"
                    describedBy={unrecordedNoteId}
                  />
                  <InfoRow
                    icon={<Clock size={16} />}
                    label="Conexão"
                    value="Não registrada"
                    describedBy={unrecordedNoteId}
                  />
                  <p id={unrecordedNoteId} className="sm:col-span-2 text-[11px] text-text-muted">
                    {consumptionUnrecordedNote}
                  </p>
                </>
              )}
            </div>
          </DetailCard>
          <OptionalCard title="Linha do tempo" section={timeline}>
            {(data) => <VoucherTimeline timeline={data} />}
          </OptionalCard>
          {canSeeNotifications && (
            <OptionalCard title="Envios" section={notifications}>
              {(data) => <VoucherNotificationsTable items={data} />}
            </OptionalCard>
          )}
          {/* Validações é leitura da GAV: fora do escopo do parceiro. */}
          {!partnerScope && (
            <OptionalCard title="Validações" section={validations}>
              {(data) => <VoucherValidationsTable items={data} />}
            </OptionalCard>
          )}
          {canSeeTse && (
            <OptionalCard title="TSE" section={tse}>
              {(data) => <VoucherTseCard info={data} />}
            </OptionalCard>
          )}
        </div>
      </section>

      {partnerScope && isConsumed && (
        <section
          aria-label="Comprovante"
          className="print-receipt hidden print:block p-6 text-black"
        >
          <h2 className="text-xl font-semibold">Comprovante de entrega</h2>
          <dl className="mt-4 space-y-2 text-sm">
            <div>
              <dt className="font-bold">Cliente</dt>
              <dd>{v.beneficiary?.name ?? v.beneficiaryName ?? '—'}</dd>
            </div>
            <div>
              <dt className="font-bold">Brinde</dt>
              <dd>{v.benefit?.name ?? v.benefitName ?? '—'}</dd>
            </div>
            <div>
              <dt className="font-bold">Valor</dt>
              <dd>
                {formatPartnerVoucherValue({
                  valueCents: v.valueSnapshotCents,
                  quantitativeReference: isQuantitativeVoucher(v),
                })}
              </dd>
            </div>
            <div>
              <dt className="font-bold">Consumido em</dt>
              <dd>{v.consumedAt ? formatDateTimeSaoPaulo(v.consumedAt) : 'Não registrado'}</dd>
            </div>
            <div>
              <dt className="font-bold">Estabelecimento</dt>
              <dd>{v.establishment?.name ?? v.establishmentName ?? '—'}</dd>
            </div>
          </dl>
        </section>
      )}

      {emailModal?.id === v.id && (
        <SendVoucherEmailModal
          // Uma instância por abertura: o formulário nasce vazio e a
          // mutation é desta abertura.
          key={emailModal.nonce}
          voucher={v}
          onClose={() => setEmailModal(null)}
          onSent={() =>
            // Agenda pelo VOUCHER, não pela abertura: o envio aconteceu e
            // "Envios" de A deve recarregar mesmo que o modal já tenha sido
            // fechado. Se o 202 chegar com a página em outro voucher (ou
            // desmontada), o hook recusa (`forScope`).
            scheduleInvalidation(
              queryKeys.vouchers.notifications(v.id),
              NOTIFICATIONS_RECHECK_MS,
              v.id,
            )
          }
        />
      )}

      {showCancelModal && (
        <CancelVoucherModal voucher={v} onClose={() => setShowCancelModal(false)} />
      )}
    </div>
  )
}
