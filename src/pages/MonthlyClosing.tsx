import { useCallback, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import {
  AlertTriangle,
  ExternalLink,
  FileCheck,
  FileWarning,
  MoreHorizontal,
  X,
} from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { PageHeader } from '../components/@core/PageHeader'
import { Combobox, PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { StatusBadge, type BadgeTone } from '../components/list/StatusBadge'
import { QuantitativeNote } from '../features/partners/statement-flow/QuantitativeNote'
import { Can } from '../features/auth/components/Can'
import { usePermission } from '../features/auth/hooks/use-permission'
import { requirementForPath } from '../features/auth/permissions/route-permissions'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { useEscapeKey } from '../hooks/use-escape-key'
import { useFocusTrap } from '../hooks/use-focus-trap'
import { presentParam } from '../lib/search-params'
import {
  getStatementDetail,
  listStatements,
  transitionStatementsBatch,
} from '../features/statements/api/statements-api'
import {
  BATCH_ACTIONS,
  CLOSING_STAGES,
  NOT_CLOSED_STAGE_KEY,
  STATEMENT_BATCH_LIMIT,
  approvalBlockersFor,
  availabilityFor,
  detailedStatementPath,
  formatDaysSince,
  previousMonth,
  rejectionOf,
  rowActionsEmptyMessage,
  rowActionsFor,
  summarizeStages,
} from '../features/statements/monthly-closing'
import {
  describeBatchItemFailure,
  describeBatchRequestRefusal,
} from '../features/statements/batch-transition-error'
import {
  BatchConfirmDialog,
  type ApprovalCandidate,
} from '../features/statements/components/BatchConfirmDialog'
import { RejectionReasonPopover } from '../features/statements/components/RejectionReasonPopover'
import { StatementInvoicePanel } from '../features/statements/components/StatementInvoicePanel'
import {
  billingLabel,
  companyOptions,
  salesUnitLabel,
  salesUnitOptions,
} from '../features/statements/sales-unit'
import { statementDetailPatch } from '../features/statements/statement-mappers'
import { statementPagePath } from '../features/statements/statement-routes'
import type {
  BatchStatementAction,
  BatchTransitionItem,
  StatementDetail,
  StatementListItem,
  StatementStatus,
} from '../features/statements/types/statement.types'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { formatCentsBRL } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import type { PageResult } from '../types/pagination.types'

/**
 * A cor do `StatusBadge` da coluna Status — OPEN/CLOSED em vermelho, igual ao
 * cartão "Não fechados".
 */
function statusTone(status: StatementStatus): BadgeTone {
  switch (status) {
    case 'PAID':
    case 'APPROVED':
      return 'green'
    case 'REJECTED':
    case 'OPEN':
    case 'CLOSED':
      return 'red'
    case 'PENDING_ATTACHMENT':
      return 'amber'
    default:
      return 'slate'
  }
}

/**
 * O rótulo da linha. `CLOSING_STAGES` não cobre `OPEN`/`CLOSED` — não são
 * etapas do fluxo — mas a linha ainda precisa de um texto legível quando o
 * operador chega nelas pelo cartão "Não fechados".
 */
function statusLabel(status: StatementStatus): string {
  const stage = CLOSING_STAGES.find((s) => s.status === status)
  if (stage) return stage.label
  if (status === 'OPEN') return 'Em aberto'
  if (status === 'CLOSED') return 'Fechado'
  return status
}

/** O que a rota `/financeiro/detalhado` exige — lido de `ROUTE_PERMISSIONS`, não repetido. */
const DETAILED_STATEMENT_REQUIREMENT = requirementForPath('/financeiro/detalhado')!

/**
 * `whitespace-nowrap` em toda célula: nenhuma coluna quebra o próprio conteúdo
 * ("há 3 dias", "Ver NF", o selo de status) para ceder espaço a outra. O que
 * não couber rola na horizontal, dentro do `overflow-x-auto` da tabela.
 */
const TH_CLASS =
  'px-5 py-4 text-[11px] font-semibold uppercase tracking-wider text-text-muted whitespace-nowrap'
const TD_CLASS = 'px-5 py-4 text-sm text-text-base whitespace-nowrap'
/** A única coluna de texto livre — é ela que tem teto, e corta com reticências. */
const PARTNER_CELL_CLASS = 'flex flex-col gap-1 min-w-[180px] max-w-[320px]'

/** Quantas colunas a tabela tem — o esqueleto e a linha de "vazio" seguem o cabeçalho. */
const COLUMN_COUNT = 10

/** O recorte de `StatementListItem` que o modal de confirmação precisa. */
function toApprovalCandidate(item: StatementListItem): ApprovalCandidate {
  return {
    id: item.id,
    establishmentName: item.establishment?.name ?? item.id,
    totalDueCents: item.totalDueCents,
    billedTo: item.billedTo,
    hasAttachment: item.hasAttachment,
    establishmentId: item.establishment?.id,
    salesUnit: item.salesUnit,
  }
}

/** O parceiro e, quando há, a sala — um parceiro com três salas tem três linhas iguais sem ela. */
function rowLabel(item: StatementListItem): string {
  const name = item.establishment?.name ?? item.id
  return item.salesUnit === undefined ? name : `${name} · ${salesUnitLabel(item)}`
}

/** Os filtros de empresa e sala (PP-198), na URL como os demais. */
const COMPANY_FILTER_PARAM = 'company'
const SALES_UNIT_FILTER_PARAM = 'salesUnit'

/**
 * Uma página só, e é uma decisão.
 *
 * O universo é de dezenas de parceiros por mês, não milhares, e o resumo por
 * etapa e a seleção múltipla só respondem certo sobre o conjunto INTEIRO: um
 * resumo da página 1 e uma seleção que some ao paginar seriam duas mentiras
 * pequenas. O teto do lote (100) é menor que este, então o aviso de seleção
 * excedida continua sendo o limite que o operador encontra.
 */
const PAGE_SIZE = 200

/**
 * A ação em curso no modal. `null` quando nenhum está aberto.
 *
 * `scope` diz de onde ela veio — dos botões do lote ou do menu de uma linha
 * (PP-324). O pedido e a confirmação são os mesmos; o que muda é o que acontece
 * com a SELEÇÃO depois: a ação de uma linha não é sobre ela.
 */
type PendingAction = {
  action: BatchStatementAction
  ids: string[]
  scope: 'batch' | 'row'
} | null

export function MonthlyClosing() {
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const { hasPermission } = usePermission()

  // O mês vive no ENDEREÇO, não em estado local: recarregar, compartilhar o
  // link e voltar pelo histórico têm de reabrir o mesmo mês. O padrão é o mês
  // anterior porque é o que acabou de fechar — o corrente ainda está sendo
  // escriturado e não tem o que aprovar.
  const period = searchParams.get('period') ?? previousMonth()
  const stage = searchParams.get('stage') ?? ''
  // Lido por `presentParam`: esta tela não passa por `useListState`, e um
  // `establishment=undefined` cru viraria filtro de parceiro (PP-323).
  const establishment = presentParam(searchParams, 'establishment')

  // Empresa e sala (PP-198), na URL como os demais filtros. O contexto do
  // cabeçalho (PP-98) não pré-preenche: esta rota não o habilita, e o
  // cabeçalho mostraria a empresa desabilitada enquanto a página filtra por
  // ela. Ligar os dois é da PP-105.
  const requestedCompany = searchParams.get(COMPANY_FILTER_PARAM) || null
  const requestedSalesUnit = searchParams.get(SALES_UNIT_FILTER_PARAM) || null

  const setParam = useCallback(
    (name: string, value: string | null) => {
      const next = new URLSearchParams(searchParams)
      if (value) next.set(name, value)
      else next.delete(name)
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  const setCompany = (id: string | null) => {
    const next = new URLSearchParams(searchParams)
    if (id) next.set(COMPANY_FILTER_PARAM, id)
    else next.delete(COMPANY_FILTER_PARAM)
    // A sala escolhida pode não ser da empresa nova; recomeçar dela é o que
    // não deixa um recorte vazio sem motivo aparente.
    next.delete(SALES_UNIT_FILTER_PARAM)
    setSearchParams(next, { replace: true })
  }
  const setSalesUnit = (id: string | null) => setParam(SALES_UNIT_FILTER_PARAM, id)

  const listParams = useMemo(
    () => ({ period, limit: PAGE_SIZE, establishment: establishment ?? undefined }),
    [period, establishment],
  )
  const query = useQuery({
    queryKey: queryKeys.statements.list(listParams),
    queryFn: () => listStatements(listParams),
  })

  const allItems = useMemo(() => query.data?.items ?? [], [query.data])

  /**
   * O mês NÃO coube na página.
   *
   * `PAGE_SIZE` é exatamente o teto do `STATEMENT_LIST_SPEC`, então não há como
   * pedir mais numa chamada. Ignorar `total` — que era o que esta tela fazia —
   * significa mostrar 200 de N, resumir 200 de N e deixar o operador fechar o
   * mês achando que viu tudo. Um resumo silenciosamente incompleto sobre
   * dinheiro é pior do que resumo nenhum.
   */
  const total = query.data?.total ?? allItems.length
  const truncated = total > allItems.length

  // Empresa e sala filtram EM MEMÓRIA, sobre o mês que já veio, e é por isso
  // que as opções dos dois seletores saem de `allItems`: um filtro mandado à
  // API encolheria a própria lista de onde as opções são tiradas, e o seletor
  // passaria a oferecer só a sala já escolhida. O resumo por etapa, ao
  // contrário da etapa, segue o recorte — "quanto falta aprovar NESTA sala" é
  // a pergunta de quem filtra por ela.
  //
  // Pelo mesmo motivo, um valor pedido na URL que não está entre as opções do
  // mês não filtra: o seletor estático não o mostraria — exibiria "Todas" e
  // esconderia o botão de limpar — enquanto a lista sairia vazia. É a empresa
  // sem extrato no mês, ou a sala de outro mês que ficou em `?salesUnit` ao
  // trocar o período.
  const companyChoices = useMemo(() => companyOptions(allItems), [allItems])
  const company = companyChoices.some((o) => o.value === requestedCompany) ? requestedCompany : null
  const salesUnitChoices = useMemo(() => salesUnitOptions(allItems, company), [allItems, company])
  const salesUnit = salesUnitChoices.some((o) => o.value === requestedSalesUnit)
    ? requestedSalesUnit
    : null
  const scopedItems = useMemo(
    () =>
      allItems.filter(
        (item) =>
          (!company || item.company?.id === company) &&
          (!salesUnit || item.salesUnit?.id === salesUnit),
      ),
    [allItems, company, salesUnit],
  )
  const summary = useMemo(() => summarizeStages(scopedItems), [scopedItems])
  // O card "Não fechados" soma DOIS status (OPEN e CLOSED); os demais somam
  // um só. Filtrar pelo cartão ativo — não por igualdade de status — é o que
  // faz os dois caminhos convergirem sem um `if` especial para esse cartão.
  const activeCard = useMemo(() => summary.find((s) => s.status === stage), [summary, stage])
  const items = useMemo(
    () =>
      activeCard
        ? scopedItems.filter((item) => activeCard.statuses.includes(item.status))
        : scopedItems,
    [scopedItems, activeCard],
  )

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [pending, setPending] = useState<PendingAction>(null)
  const [results, setResults] = useState<BatchTransitionItem[] | null>(null)

  // A seleção não sobrevive à troca de mês, de parceiro OU de etapa: os ids
  // do recorte anterior não existem no novo (ou não estão mais visíveis), e um
  // lote montado sobre eles pediria extratos que o operador não está mais
  // vendo.
  //
  // Ajustado DURANTE a renderização e não num efeito. O reset tem de valer
  // também quando o filtro muda pelo endereço — voltar no histórico, colar um
  // link — e não só pelos seletores, então prendê-lo ao `onChange` deixaria o
  // caminho de trás sem reset. Um efeito faria o mesmo trabalho uma
  // renderização depois, com a lista nova já pintada sobre a seleção velha.
  const selectionKey = `${period}:${establishment ?? ''}:${company ?? ''}:${salesUnit ?? ''}:${stage}`
  const [lastSelectionKey, setLastSelectionKey] = useState(selectionKey)
  if (lastSelectionKey !== selectionKey) {
    setLastSelectionKey(selectionKey)
    setSelectedIds([])
    setResults(null)
  }

  const byId = useMemo(() => new Map(allItems.map((item) => [item.id, item] as const)), [allItems])
  const selected = useMemo(
    () => selectedIds.map((id) => byId.get(id)).filter((i): i is StatementListItem => !!i),
    [selectedIds, byId],
  )
  const nameOf = (id: string) => {
    const row = byId.get(id)
    return row ? rowLabel(row) : id
  }

  const toggle = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds((current) => current.filter((x) => x !== id))
      return
    }
    // Checado fora do updater: updaters de `setState` rodam duas vezes em
    // StrictMode (dev), e um efeito colateral (`notify.warning`) dentro dele
    // sairia duplicado.
    if (selectedIds.length >= STATEMENT_BATCH_LIMIT) {
      notify.warning(
        'Limite do lote',
        `Selecione no máximo ${STATEMENT_BATCH_LIMIT} extratos por vez.`,
      )
      return
    }
    setSelectedIds((current) => [...current, id])
  }

  const toggleAllVisible = () => {
    const visibleIds = items.map((item) => item.id)
    const allSelected = visibleIds.every((id) => selectedIds.includes(id))
    if (allSelected) {
      setSelectedIds((current) => current.filter((id) => !visibleIds.includes(id)))
      return
    }
    if (visibleIds.length > STATEMENT_BATCH_LIMIT) {
      notify.warning(
        'Limite do lote',
        `São ${visibleIds.length} extratos neste recorte e o lote aceita ${STATEMENT_BATCH_LIMIT}. Filtre por etapa ou selecione manualmente.`,
      )
      return
    }
    setSelectedIds(visibleIds)
  }

  const mutation = useMutation({
    mutationFn: transitionStatementsBatch,
    // O erro é tratado no próprio `catch` de quem chama `mutateAsync` (recusa
    // inline no modal, ou toast próprio). Sem a flag, o default do
    // `MutationCache` mostraria um segundo toast por cima.
    meta: { skipGlobalErrorToast: true },
  })

  const [refusal, setRefusal] = useState<string | null>(null)

  // O extrato cujo painel de NF está aberto (PP-67 embutido, PP-73). `null`
  // quando nenhum está — um id, não o item inteiro, para que o painel sempre
  // leia o `item` mais recente de `byId` (abaixo), já atualizado por
  // `handleNfChanged` ou por um refetch.
  const [nfRowId, setNfRowId] = useState<string | null>(null)

  // O DETALHE do extrato aberto — nunca a linha da lista. `StatementListItem`
  // documenta `hasAttachment` como "a lista não resolve o anexo": alimentar o
  // painel com `item.attachment` fazia um extrato SUBMITTED/IN_REVIEW com NF
  // perder "Ver NF"/"Baixar"/"Substituir"/"Excluir", e um PENDING_ATTACHMENT
  // com chave oferecer "Enviar NF" para um `STATEMENT_ATTACHMENT_EXISTS`.
  const nfDetailQuery = useQuery({
    queryKey: queryKeys.statements.detail(nfRowId ?? ''),
    queryFn: () => getStatementDetail(nfRowId as string),
    enabled: !!nfRowId,
  })
  // Se o modal interno do `StatementInvoicePanel` (enviar/excluir/substituir)
  // está aberto — suprime o Esc deste painel enquanto ele estiver, pelo mesmo
  // motivo do Esc duplo em `PartnerDetails`.
  const [nfModalOpen, setNfModalOpen] = useState(false)

  const nfDialogRef = useFocusTrap(!!nfRowId)
  useEscapeKey(() => setNfRowId(null), !!nfRowId && !nfModalOpen)

  /**
   * Funde a resposta de uma ação do painel de NF de volta no cache do
   * DETALHE (o que o painel lê) e no cache da LISTA (a linha e o resumo), sem
   * esperar o refetch que a invalidação do próprio painel já dispara em
   * paralelo.
   */
  const handleNfChanged = (detail: StatementDetail) => {
    queryClient.setQueryData(queryKeys.statements.detail(detail.id), detail)
    queryClient.setQueryData<PageResult<StatementListItem>>(
      queryKeys.statements.list(listParams),
      (prev) =>
        prev && {
          ...prev,
          items: prev.items.map((it) =>
            it.id === detail.id
              ? {
                  ...it,
                  ...statementDetailPatch(detail),
                  statusChangedAt: detail.statusChangedAt,
                }
              : it,
          ),
        },
    )
  }

  const runBatch = async (input: {
    action: BatchStatementAction
    ids: string[]
    scope: 'batch' | 'row'
    reason?: string
    password?: string
  }) => {
    setRefusal(null)
    try {
      const result = await mutation.mutateAsync({
        statementIds: input.ids,
        action: input.action,
        reason: input.reason,
        password: input.password,
      })

      if (input.scope === 'row') {
        // A ação veio do menu de UMA linha: a seleção das outras é de outro
        // lote, que o operador ainda está montando, e fica como estava. Só a
        // linha movida sai — dela e do resultado do lote anterior, onde podia
        // estar listada como recusada.
        const applied = result.items
          .filter((item) => item.outcome === 'APPLIED')
          .map((item) => item.statementId)
        setSelectedIds((current) => current.filter((id) => !applied.includes(id)))
        setResults(
          (current) => current?.filter((item) => !applied.includes(item.statementId)) ?? null,
        )
        setPending(null)
        await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })

        // Sucesso só com o APPLIED da própria linha na resposta — uma resposta
        // sem o item dela não confirma nada, e anunciar "concluída" ali seria
        // dizer ao operador que o extrato andou quando pode não ter andado.
        const own = result.items.find((item) => input.ids.includes(item.statementId))
        if (own?.outcome === 'APPLIED') {
          notify.success('Ação concluída', 'Extrato atualizado.')
        } else if (own?.outcome === 'REFUSED') {
          notify.error('Extrato não atualizado', describeBatchItemFailure(own, 'single'))
        } else {
          notify.error(
            'Extrato não atualizado',
            'A resposta não confirmou a mudança deste extrato. Confira o status na lista.',
          )
        }
        return
      }

      setResults(result.items)
      // Os RECUSADOS continuam selecionados e os aplicados saem: o operador
      // age sobre o que sobrou sem refazer a seleção, que é o ponto inteiro de
      // devolver o resultado item a item.
      setSelectedIds(
        result.items.filter((item) => item.outcome === 'REFUSED').map((item) => item.statementId),
      )
      setPending(null)
      await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })

      if (result.refused === 0) {
        notify.success('Ação concluída', `${result.applied} extrato(s) atualizado(s).`)
      } else {
        notify.warning(
          'Concluído em parte',
          `${result.applied} atualizado(s), ${result.refused} recusado(s).`,
        )
      }
    } catch (err) {
      const described = describeBatchRequestRefusal(
        err,
        input.action,
        input.scope === 'row' ? 'single' : 'batch',
      )
      // A recusa da senha mantém o modal ABERTO e a seleção intacta — fechá-lo
      // obrigaria o operador a refazer a conferência inteira por um erro de
      // digitação. Qualquer outra recusa fecha, porque não há o que corrigir
      // ali dentro.
      if (described.password) {
        setRefusal(described.description)
      } else {
        setPending(null)
        notify.error(described.title, described.description)
      }
    }
  }

  const errorMessage = query.isError
    ? describeApiError(query.error, {
        byStatus: { 403: 'Seu perfil não tem acesso ao fechamento mensal.' },
        byCode: { ...COMMON_API_ERROR_MESSAGES },
        fallback: 'Não foi possível carregar os extratos do mês.',
      })
    : null

  const nfRow = nfRowId ? (byId.get(nfRowId) ?? null) : null

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader
        breadcrumb={[
          { label: 'Início', to: '/' },
          { label: 'Financeiro' },
          { label: 'Fechamento Mensal' },
        ]}
        title="Fechamento Mensal"
        subtitle="Todos os extratos do mês, num lugar só — confira, analise, aprove e rejeite em lote."
      />

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            Mês
          </span>
          <input
            type="month"
            aria-label="Mês"
            value={period}
            onChange={(e) => setParam('period', e.target.value || null)}
            className="rounded-xl border border-border bg-input px-4 py-2.5 text-sm font-medium text-text-base outline-none focus:border-primary"
          />
          </label>

          <label className="flex flex-col gap-1 w-56">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Parceiro
            </span>
            <Combobox
              namespace="monthly-closing-establishment"
              value={establishment}
              onChange={(id) => setParam('establishment', id)}
              fetchOptions={(search) =>
                listEstablishments({ search: search || undefined, limit: PICKER_PAGE_SIZE })
              }
              fetchById={getEstablishment}
              getId={(e) => e.id}
              getLabel={(e) => e.name}
              placeholder="Todos os parceiros"
              size="sm"
            />
          </label>

          <label className="flex flex-col gap-1 w-56">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Empresa
            </span>
            <Combobox
              id="monthly-closing-company"
              value={company}
              onChange={setCompany}
              options={companyChoices}
              placeholder="Todas as empresas"
              emptyMessage="Nenhuma empresa nos extratos do mês."
              clearable
              size="sm"
            />
          </label>

          <label className="flex flex-col gap-1 w-56">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Sala
            </span>
            <Combobox
              id="monthly-closing-sales-unit"
              value={salesUnit}
              onChange={setSalesUnit}
              options={salesUnitChoices}
              placeholder="Todas as salas"
              emptyMessage="Nenhuma sala nos extratos do mês."
              clearable
              size="sm"
            />
          </label>
      </div>

      {truncated && (
        <div
          data-slot="truncation-warning"
          role="alert"
          className="flex gap-2 rounded-2xl border border-amber-400/60 bg-amber-400/10 p-4 text-sm font-bold text-text-base"
        >
          <AlertTriangle size={18} className="shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            {/*
              "Filtre por parceiro", e não "por etapa": a etapa é aplicada em
              memória sobre o que já veio (os cartões de resumo precisam do mês
              inteiro), então ela não traz os extratos que ficaram de fora. O
              parceiro é o único filtro que vai à API e reduz o recorte.
            */}
            Este mês tem {total} extratos e a tela carrega no máximo {PAGE_SIZE}. O resumo e a lista
            abaixo cobrem só os {allItems.length} carregados — filtre por parceiro para trabalhar o
            mês em partes antes de aprovar.
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        {summary.map((s) => {
          const active = stage === s.status
          // Em destaque sempre, não só quando há contagem: o cartão existe
          // para chamar atenção de que o fechamento automático pode ter
          // divergido, e "fica vermelho só quando dá zero" devolveria o
          // operador a vigiar um número em vez de confiar na cor.
          const isNotClosed = s.status === NOT_CLOSED_STAGE_KEY
          return (
            <button
              key={s.status}
              type="button"
              aria-pressed={active}
              onClick={() => setParam('stage', active ? null : s.status)}
              className={`flex h-full min-h-[120px] flex-col justify-between rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                isNotClosed
                  ? active
                    ? 'border-red-500 bg-red-500/10'
                    : 'border-red-400/50 bg-red-400/5 hover:border-red-500'
                  : active
                    ? 'border-primary bg-primary/10'
                    : 'border-border bg-card hover:border-primary/60'
              }`}
            >
              <span
                className={`block text-[11px] font-semibold uppercase leading-snug tracking-wider ${
                  isNotClosed ? 'text-red-600' : 'text-text-muted'
                }`}
              >
                {s.label}
              </span>
              <div className="mt-auto pt-3">
                <span
                  className={`block text-2xl font-bold leading-none tabular-nums ${
                    isNotClosed ? 'text-red-600' : 'text-text-base'
                  }`}
                >
                  {s.count}
                </span>
                <span
                  className={`mt-1.5 block text-xs font-medium tabular-nums ${isNotClosed ? 'text-red-600/80' : 'text-text-muted'}`}
                >
                  {formatCentsBRL(s.totalCents)}
                </span>
              </div>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-bold text-text-muted" data-slot="selection-count">
          {selectedIds.length} selecionado(s)
        </span>
        {BATCH_ACTIONS.map(({ action, label }) => {
          const availability = availabilityFor(action, selected)
          return (
            <button
              key={action}
              type="button"
              disabled={!availability.enabled}
              title={availability.reason || undefined}
              aria-describedby={availability.enabled ? undefined : `why-${action}`}
              onClick={() => {
                setResults(null)
                setPending({ action, ids: selectedIds, scope: 'batch' })
              }}
              className="rounded-2xl border border-border px-4 py-2.5 text-sm font-semibold text-text-base enabled:hover:border-primary enabled:hover:text-primary disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              {label}
            </button>
          )
        })}
        {BATCH_ACTIONS.map(({ action }) => {
          const availability = availabilityFor(action, selected)
          if (availability.enabled) return null
          // O motivo existe no DOM mesmo quando a dica de ferramenta não é
          // alcançável — um botão desabilitado não recebe foco nem hover em
          // leitor de tela, e "desabilitado sem explicação" é o que faz alguém
          // concluir que a tela está quebrada.
          return (
            <span key={action} id={`why-${action}`} className="sr-only">
              {availability.reason}
            </span>
          )
        })}
      </div>

      {results && results.some((item) => item.outcome === 'REFUSED') && (
        <div
          data-slot="batch-results"
          className="rounded-2xl border border-amber-400/60 bg-amber-400/10 p-5"
        >
          <p className="text-sm font-semibold text-text-base">
            {results.filter((i) => i.outcome === 'APPLIED').length} atualizado(s),{' '}
            {results.filter((i) => i.outcome === 'REFUSED').length} recusado(s). Os recusados
            continuam selecionados.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {results
              .filter((item) => item.outcome === 'REFUSED')
              .map((item) => (
                <li key={item.statementId} className="text-sm text-text-muted">
                  <span className="font-bold text-text-base">{nameOf(item.statementId)}</span> —{' '}
                  {describeBatchItemFailure(item)}
                </li>
              ))}
          </ul>
        </div>
      )}

      <div className="overflow-hidden rounded-[28px] border border-border bg-card">
        {query.isError ? (
          <div className="p-10 text-center">
            <p className="text-sm font-bold text-red-500">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="mt-3 text-sm font-semibold text-primary cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left">
              <thead className="bg-card/60 border-b border-border/60">
                <tr>
                  <th className={TH_CLASS}>
                    <input
                      type="checkbox"
                      aria-label="Selecionar todos do recorte"
                      checked={items.length > 0 && items.every((i) => selectedIds.includes(i.id))}
                      onChange={toggleAllVisible}
                    />
                  </th>
                  <th className={TH_CLASS}>Parceiro</th>
                  <th className={TH_CLASS}>Sala / CNPJ</th>
                  <th className={TH_CLASS}>Status</th>
                  <th className={`${TH_CLASS} text-right`}>Consumidos</th>
                  <th className={`${TH_CLASS} text-right`}>Total</th>
                  <th className={TH_CLASS}>NF</th>
                  <th className={TH_CLASS}>Parado há</th>
                  <th className={TH_CLASS}>Extrato</th>
                  <th className={TH_CLASS}>Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 bg-surface">
                {query.isPending ? (
                  Array.from({ length: 6 }, (_, i) => (
                    <tr key={i} data-slot="skeleton-row">
                      {Array.from({ length: COLUMN_COUNT }, (_c, j) => (
                        <td key={j} className="px-5 py-5">
                          <div className="h-4 rounded-lg bg-border/60 animate-pulse" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={COLUMN_COUNT}
                      className="px-5 py-12 text-center text-sm text-text-muted"
                    >
                      Nenhum extrato neste recorte.
                    </td>
                  </tr>
                ) : (
                  items.map((item) => {
                    const blockers = approvalBlockersFor(item)
                    const detailedPath = detailedStatementPath(item)
                    const rowActions = rowActionsFor(item, hasPermission)
                    const rowName = item.establishment?.name ?? item.id
                    const rejection = rejectionOf(item)
                    return (
                      <tr key={item.id} data-slot="statement-row" className="hover:bg-primary/5">
                        <td className={TD_CLASS}>
                          <input
                            type="checkbox"
                            aria-label={`Selecionar ${rowLabel(item)}`}
                            checked={selectedIds.includes(item.id)}
                            onChange={() => toggle(item.id)}
                          />
                        </td>
                        <td className={`${TD_CLASS} font-bold`}>
                          {/*
                            O nome e o aviso em LINHAS próprias, com largura
                            limitada. Lado a lado na mesma célula, "sem nota
                            fiscal, sem CNPJ de faturamento" alargava a coluna
                            do parceiro e espremia as outras até o conteúdo
                            delas quebrar (PP-322). O nome cortado continua
                            inteiro no `title`.
                          */}
                          <div className={PARTNER_CELL_CLASS}>
                            {/* O nome abre a página DESTE extrato (PP-59, PP-198 —
                                um mês pode ter um por sala). Sem o parceiro na
                                linha não há endereço a montar. */}
                            {item.establishment?.id && item.establishment.name ? (
                              <Link
                                to={statementPagePath(item.establishment.id, item.period, item.id)}
                                className="truncate hover:text-primary hover:underline"
                                title={item.establishment.name}
                              >
                                {item.establishment.name}
                              </Link>
                            ) : (
                              <span className="truncate" title={item.establishment?.name}>
                                {item.establishment?.name ?? '—'}
                              </span>
                            )}
                            {blockers.length > 0 && (
                              <span
                                data-slot="row-blocker"
                                className="flex items-center gap-1 text-xs font-semibold text-amber-600"
                              >
                                <FileWarning size={14} className="shrink-0" aria-hidden="true" />
                                <span className="truncate" title={blockers.join(', ')}>
                                  {blockers.join(', ')}
                                </span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={TD_CLASS} data-slot="sales-unit-cell">
                          {/* A sala e, embaixo, contra quem ela fatura (PP-198) —
                              substitui a antiga coluna "CNPJ faturado", que é a
                              mesma informação sem a sala. */}
                          <div className="flex flex-col gap-0.5">
                            <span className="font-bold">{salesUnitLabel(item)}</span>
                            <span className="font-mono text-xs text-text-muted">
                              {billingLabel(item) ?? '—'}
                            </span>
                          </div>
                        </td>
                        <td className={TD_CLASS}>
                          {/*
                            O motivo da rejeição junto do status (PP-339): quem
                            vê "Rejeitado" precisa saber por quê sem abrir outra
                            tela. Só existe na linha rejeitada que traz motivo.
                          */}
                          <div className="flex items-center gap-2">
                            <StatusBadge
                              tone={statusTone(item.status)}
                              label={statusLabel(item.status)}
                            />
                            {rejection && (
                              <RejectionReasonPopover rejection={rejection} subject={rowName} />
                            )}
                          </div>
                        </td>
                        <td className={`${TD_CLASS} text-right`}>
                          {item.consumedCount}
                          {/* PP-95: o Q fica à parte, fora da contagem e do valor. */}
                          <QuantitativeNote count={item.quantitativeCount ?? 0} />
                        </td>
                        <td className={`${TD_CLASS} font-bold text-right`}>
                          {formatCentsBRL(item.totalDueCents)}
                        </td>
                        <td className={TD_CLASS}>
                          <button
                            type="button"
                            onClick={() => setNfRowId(item.id)}
                            className="inline-flex items-center gap-1 text-sm font-semibold text-primary cursor-pointer"
                          >
                            {item.hasAttachment === false ? (
                              <>
                                <FileWarning size={14} aria-hidden="true" /> Sem NF
                              </>
                            ) : (
                              <>
                                <FileCheck size={14} aria-hidden="true" /> Ver NF
                              </>
                            )}
                          </button>
                        </td>
                        <td className={`${TD_CLASS} text-text-muted`}>
                          {formatDaysSince(item.statusChangedAt)}
                        </td>
                        <td className={TD_CLASS}>
                          {/*
                            Atalho pra página do extrato, separado do painel de
                            NF (PP-67).

                            `status=CONSUMED` explícito: com `period` na URL o
                            Extrato Detalhado não aplica o próprio padrão
                            (`initial` só vale para entrada limpa) e abriria com
                            TODOS os status — um total que não bate com o
                            `totalDueCents` deste extrato.

                            Atrás do MESMO requisito da rota de destino (que não
                            é o desta tela): sem ele, o link levaria a um
                            redirect — um beco sem saída.

                            Sem o parceiro na linha também não há link: um
                            `establishment=undefined` na URL abre o destino com
                            um filtro que não é de ninguém (PP-323).
                          */}
                          {detailedPath ? (
                            <Can
                              requirement={DETAILED_STATEMENT_REQUIREMENT}
                              fallback={<span className="text-text-muted">—</span>}
                            >
                              <Link
                                to={detailedPath}
                                className="inline-flex items-center gap-1 text-sm font-semibold text-primary"
                              >
                                Abrir <ExternalLink size={14} aria-hidden="true" />
                              </Link>
                            </Can>
                          ) : (
                            <span className="text-text-muted">—</span>
                          )}
                        </td>
                        <td className={TD_CLASS}>
                          {/*
                            As ações DESTE extrato (PP-324): as do lote, só as
                            que o status dele e a permissão de quem vê
                            permitem. O controle existe em toda linha, mesmo
                            sem ação — um menu que diz "nenhuma ação" responde
                            a pergunta; uma célula vazia deixa a dúvida se a
                            tela carregou.

                            `Menu` do Headless UI: setas, Enter, Esc e a
                            volta do foco ao botão já vêm dele.
                          */}
                          <Menu>
                            <MenuButton
                              aria-label={`Ações de ${rowName}`}
                              title="Ações"
                              className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
                            >
                              <MoreHorizontal size={18} aria-hidden="true" />
                            </MenuButton>
                            <MenuItems
                              anchor="bottom end"
                              className="z-30 min-w-48 rounded-2xl border border-border bg-card p-1.5 shadow-xl focus:outline-none"
                            >
                              {rowActions.length === 0 && (
                                <p
                                  data-slot="row-actions-empty"
                                  className="px-3 py-2 text-sm text-text-muted"
                                >
                                  {rowActionsEmptyMessage(item)}
                                </p>
                              )}
                              {rowActions.map(({ action, label }) => (
                                <MenuItem key={action}>
                                  {({ focus }) => (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPending({ action, ids: [item.id], scope: 'row' })
                                      }
                                      className={`w-full rounded-xl px-3 py-2 text-left text-sm font-bold text-text-base cursor-pointer ${
                                        focus ? 'bg-primary/10' : ''
                                      }`}
                                    >
                                      {label}
                                    </button>
                                  )}
                                </MenuItem>
                              ))}
                            </MenuItems>
                          </Menu>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pending && (
        <BatchConfirmDialog
          action={pending.action}
          statements={pending.ids
            .map((id) => byId.get(id))
            .filter((i): i is StatementListItem => !!i)
            .map(toApprovalCandidate)}
          refusal={refusal}
          submitting={mutation.isPending}
          onCancel={() => {
            setPending(null)
            setRefusal(null)
          }}
          onConfirm={(extra) =>
            void runBatch({
              ...extra,
              action: pending.action,
              ids: pending.ids,
              scope: pending.scope,
            })
          }
        />
      )}

      {/* Painel lateral de NF (PP-67 embutido, PP-73) — mais atrás que os
          modais do próprio `StatementInvoicePanel` (z-[100]), então um clique
          num deles nunca alcança o backdrop daqui. */}
      {nfRow && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/50 animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNfRowId(null)
          }}
        >
          <div
            ref={nfDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Nota fiscal — ${rowLabel(nfRow)}`}
            className="h-full w-full max-w-md overflow-y-auto bg-card border-l border-border p-6 shadow-2xl animate-in slide-in-from-right-8 duration-200"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h3 className="text-lg font-semibold tracking-tight text-text-base">
                  {nfRow.establishment?.name ?? 'Extrato'}
                </h3>
                <p className="text-sm text-text-muted font-medium">
                  {nfRow.period}
                  {nfRow.salesUnit !== undefined && ` · ${salesUnitLabel(nfRow)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNfRowId(null)}
                aria-label="Fechar"
                className="size-9 rounded-xl bg-surface border border-border flex items-center justify-center text-text-muted hover:text-text-base transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {nfDetailQuery.data ? (
              <StatementInvoicePanel
                statement={{
                  id: nfDetailQuery.data.id,
                  status: nfDetailQuery.data.status,
                  attachment: nfDetailQuery.data.attachment,
                }}
                establishmentName={nfRow.establishment?.name}
                period={nfDetailQuery.data.period}
                onChanged={handleNfChanged}
                onModalOpenChange={setNfModalOpen}
              />
            ) : nfDetailQuery.isError ? (
              <div className="rounded-2xl border border-red-400/60 bg-red-400/10 p-4 text-sm font-bold text-text-base">
                Não foi possível carregar o detalhe deste extrato.
                <button
                  type="button"
                  onClick={() => void nfDetailQuery.refetch()}
                  className="ml-2 text-primary underline cursor-pointer"
                >
                  Tentar novamente
                </button>
              </div>
            ) : (
              <p className="text-sm font-bold text-text-muted">
                {nfDetailQuery.isPending ? 'Carregando nota fiscal...' : null}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
