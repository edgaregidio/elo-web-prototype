import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ExternalLink, FileWarning } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import {
  listStatements,
  transitionStatementsBatch,
} from '../features/statements/api/statements-api'
import {
  BATCH_ACTIONS,
  CLOSING_STAGES,
  STATEMENT_BATCH_LIMIT,
  approvalBlockersFor,
  availabilityFor,
  formatCnpj,
  previousMonth,
  summarizeStages,
} from '../features/statements/monthly-closing'
import {
  describeBatchItemFailure,
  describeBatchRequestRefusal,
} from '../features/statements/batch-transition-error'
import type {
  BatchStatementAction,
  BatchTransitionItem,
  StatementListItem,
} from '../features/statements/types/statement.types'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { formatCentsBRL } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import { useEscapeKey } from '../hooks/use-escape-key'

const TH_CLASS = 'px-5 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted'
const TD_CLASS = 'px-5 py-4 text-sm text-text-base'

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

/** A ação em curso no modal. `null` quando nenhum está aberto. */
type PendingAction = { action: BatchStatementAction; ids: string[] } | null

export function MonthlyClosing() {
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()

  // O mês vive no ENDEREÇO, não em estado local: recarregar, compartilhar o
  // link e voltar pelo histórico têm de reabrir o mesmo mês. O padrão é o mês
  // anterior porque é o que acabou de fechar — o corrente ainda está sendo
  // escriturado e não tem o que aprovar.
  const period = searchParams.get('period') ?? previousMonth()
  const stage = searchParams.get('stage') ?? ''

  const setParam = useCallback(
    (name: string, value: string | null) => {
      const next = new URLSearchParams(searchParams)
      if (value) next.set(name, value)
      else next.delete(name)
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  const listParams = useMemo(() => ({ period, limit: PAGE_SIZE }), [period])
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
  const summary = useMemo(() => summarizeStages(allItems), [allItems])
  const items = useMemo(
    () => (stage ? allItems.filter((item) => item.status === stage) : allItems),
    [allItems, stage],
  )

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [pending, setPending] = useState<PendingAction>(null)
  const [results, setResults] = useState<BatchTransitionItem[] | null>(null)

  // A seleção não sobrevive à troca de mês: os ids do mês anterior não existem
  // no novo recorte, e um lote montado sobre eles pediria extratos que o
  // operador não está mais vendo.
  //
  // Ajustado DURANTE a renderização e não num efeito. O reset tem de valer
  // também quando o mês muda pelo endereço — voltar no histórico, colar um
  // link — e não só pelo seletor, então prendê-lo ao `onChange` deixaria o
  // caminho de trás sem reset. Um efeito faria o mesmo trabalho uma
  // renderização depois, com a lista nova já pintada sobre a seleção velha.
  const [selectionPeriod, setSelectionPeriod] = useState(period)
  if (selectionPeriod !== period) {
    setSelectionPeriod(period)
    setSelectedIds([])
    setResults(null)
  }

  const byId = useMemo(() => new Map(allItems.map((item) => [item.id, item] as const)), [allItems])
  const selected = useMemo(
    () => selectedIds.map((id) => byId.get(id)).filter((i): i is StatementListItem => !!i),
    [selectedIds, byId],
  )

  const toggle = (id: string) => {
    setSelectedIds((current) => {
      if (current.includes(id)) return current.filter((x) => x !== id)
      if (current.length >= STATEMENT_BATCH_LIMIT) {
        notify.warning(
          'Limite do lote',
          `Selecione no máximo ${STATEMENT_BATCH_LIMIT} extratos por vez.`,
        )
        return current
      }
      return [...current, id]
    })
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
  })

  const [refusal, setRefusal] = useState<string | null>(null)

  const runBatch = async (input: {
    action: BatchStatementAction
    ids: string[]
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
      const described = describeBatchRequestRefusal(err)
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

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Fechamento Mensal
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Todos os extratos do mês, num lugar só — confira, analise, aprove e rejeite em lote.
          </p>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-black uppercase tracking-widest text-text-muted">
            Mês
          </span>
          <input
            type="month"
            aria-label="Mês"
            value={period}
            onChange={(e) => setParam('period', e.target.value || null)}
            className="rounded-2xl border border-border bg-card px-4 py-3 text-sm font-bold text-text-base"
          />
        </label>
      </div>

      {truncated && (
        <div
          data-slot="truncation-warning"
          role="alert"
          className="flex gap-2 rounded-3xl border border-amber-400/60 bg-amber-400/10 p-4 text-sm font-bold text-text-base"
        >
          <AlertTriangle size={18} className="shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            Este mês tem {total} extratos e a tela carrega no máximo {PAGE_SIZE}. O resumo e a lista
            abaixo cobrem só os {allItems.length} carregados — filtre por etapa para trabalhar o mês
            em partes antes de aprovar.
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {summary.map((s) => {
          const active = stage === s.status
          return (
            <button
              key={s.status}
              type="button"
              aria-pressed={active}
              onClick={() => setParam('stage', active ? null : s.status)}
              className={`rounded-3xl border p-4 text-left transition-colors cursor-pointer ${
                active ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/60'
              }`}
            >
              <span className="block text-[11px] font-black uppercase tracking-widest text-text-muted">
                {s.label}
              </span>
              <span className="block text-2xl font-black text-text-base mt-1">{s.count}</span>
              <span className="block text-xs font-bold text-text-muted">
                {formatCentsBRL(s.totalCents)}
              </span>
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
                setPending({ action, ids: selectedIds })
              }}
              className="rounded-2xl border border-border px-4 py-2.5 text-sm font-black text-text-base enabled:hover:border-primary enabled:hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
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
          className="rounded-3xl border border-amber-400/60 bg-amber-400/10 p-5"
        >
          <p className="text-sm font-black text-text-base">
            {results.filter((i) => i.outcome === 'APPLIED').length} atualizado(s),{' '}
            {results.filter((i) => i.outcome === 'REFUSED').length} recusado(s). Os recusados
            continuam selecionados.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {results
              .filter((item) => item.outcome === 'REFUSED')
              .map((item) => (
                <li key={item.statementId} className="text-sm text-text-muted">
                  <span className="font-bold text-text-base">
                    {byId.get(item.statementId)?.establishment?.name ?? item.statementId}
                  </span>{' '}
                  — {describeBatchItemFailure(item)}
                </li>
              ))}
          </ul>
        </div>
      )}

      <div className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
        {query.isError ? (
          <div className="p-10 text-center">
            <p className="text-sm font-bold text-red-500">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="mt-3 text-sm font-black text-primary cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left">
              <thead className="bg-page/60 border-b border-border">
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
                  <th className={TH_CLASS}>Etapa</th>
                  <th className={TH_CLASS}>CNPJ faturado</th>
                  <th className={`${TH_CLASS} text-right`}>Total</th>
                  <th className={TH_CLASS}>Extrato</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {query.isPending ? (
                  Array.from({ length: 6 }, (_, i) => (
                    <tr key={i} data-slot="skeleton-row">
                      {Array.from({ length: 6 }, (_c, j) => (
                        <td key={j} className="px-5 py-5">
                          <div className="h-4 rounded-lg bg-border/60 animate-pulse" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-sm text-text-muted">
                      Nenhum extrato neste recorte.
                    </td>
                  </tr>
                ) : (
                  items.map((item) => {
                    const blockers = approvalBlockersFor(item)
                    return (
                      <tr key={item.id} data-slot="statement-row" className="hover:bg-primary/5">
                        <td className={TD_CLASS}>
                          <input
                            type="checkbox"
                            aria-label={`Selecionar ${item.establishment?.name ?? item.id}`}
                            checked={selectedIds.includes(item.id)}
                            onChange={() => toggle(item.id)}
                          />
                        </td>
                        <td className={`${TD_CLASS} font-bold`}>
                          {item.establishment?.name ?? '—'}
                          {blockers.length > 0 && (
                            <span
                              data-slot="row-blocker"
                              className="ml-2 inline-flex items-center gap-1 text-xs font-black text-amber-600"
                            >
                              <FileWarning size={14} aria-hidden="true" />
                              {blockers.join(', ')}
                            </span>
                          )}
                        </td>
                        <td className={`${TD_CLASS} text-text-muted`}>
                          {CLOSING_STAGES.find((s) => s.status === item.status)?.label ??
                            item.status}
                        </td>
                        <td className={`${TD_CLASS} font-mono text-xs`}>
                          {item.billedTo ? formatCnpj(item.billedTo.cnpj) : '—'}
                        </td>
                        <td className={`${TD_CLASS} font-bold text-right`}>
                          {formatCentsBRL(item.totalDueCents)}
                        </td>
                        <td className={TD_CLASS}>
                          {/*
                            O atalho no lugar do painel de NF embutido (PP-67,
                            bloqueado). Levar à página do extrato é o fallback
                            que o próprio ticket prevê, e é honesto: a tela não
                            finge ter o que não tem.
                          */}
                          <Link
                            to={`/financeiro/detalhado?establishment=${item.establishment?.id ?? ''}&period=${item.period}`}
                            className="inline-flex items-center gap-1 text-sm font-black text-primary"
                          >
                            Abrir <ExternalLink size={14} aria-hidden="true" />
                          </Link>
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
            .filter((i): i is StatementListItem => !!i)}
          refusal={refusal}
          submitting={mutation.isPending}
          onCancel={() => {
            setPending(null)
            setRefusal(null)
          }}
          onConfirm={(extra) =>
            void runBatch({ ...extra, action: pending.action, ids: pending.ids })
          }
        />
      )}
    </div>
  )
}

/**
 * Prende o foco dentro do diálogo enquanto ele estiver aberto, e devolve o
 * foco a quem o abriu ao fechar.
 *
 * `aria-modal="true"` é uma PROMESSA ao leitor de tela — "o resto da página
 * está inerte" — e o atributo sozinho não a cumpre: sem isto, Tab sai do
 * diálogo e passeia pela tabela atrás dele, onde há caixas de seleção que
 * mudam justamente o lote prestes a ser confirmado. Numa caixa que libera
 * pagamento, isso não é detalhe de acessibilidade.
 *
 * A lista de focáveis é recalculada a cada Tab em vez de memorizada: o botão
 * de confirmar nasce desabilitado e só habilita depois da conferência e da
 * senha, então uma lista tirada na montagem nunca o incluiria.
 */
function useFocusTrap(active: boolean) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!active) return
    const node = ref.current
    if (!node) return

    const previous = document.activeElement as HTMLElement | null
    const focusables = () =>
      Array.from(
        node.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => !el.hasAttribute('disabled'))

    focusables()[0]?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) return
      const first = list[0]
      const last = list[list.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    node.addEventListener('keydown', onKeyDown)
    return () => {
      node.removeEventListener('keydown', onKeyDown)
      // Devolver o foco é a outra metade: sem isto ele volta para o `<body>` e
      // quem navega por teclado recomeça do topo da página a cada lote.
      previous?.focus?.()
    }
  }, [active])

  return ref
}

interface ConfirmExtras {
  reason?: string
  password?: string
}

/**
 * A confirmação de uma ação em lote.
 *
 * **Um componente para as quatro ações, e não um modal de aprovação à parte.**
 * A aprovação é a que exige conferência, aviso e senha; as outras exigem menos.
 * Fossem dois componentes, a lista de extratos, o total e o resultado parcial
 * existiriam em dois lugares e divergiriam — e o requisito "a mesma conferência
 * vale para a aprovação de um só" é exatamente a afirmação de que não há duas
 * versões desta tela.
 *
 * **A senha vive aqui dentro, em estado local do modal**, e é por isso que ela
 * não sobrevive a fechá-lo: desmontar o componente leva o estado junto. Guardá-la
 * na página faria o valor persistir enquanto a tela estivesse aberta.
 */
function BatchConfirmDialog({
  action,
  statements,
  refusal,
  submitting,
  onCancel,
  onConfirm,
}: {
  action: BatchStatementAction
  statements: StatementListItem[]
  refusal: string | null
  submitting: boolean
  onCancel: () => void
  onConfirm: (extra: ConfirmExtras) => void
}) {
  const [password, setPassword] = useState('')
  const [reason, setReason] = useState('')
  const [checked, setChecked] = useState(false)

  const dialogRef = useFocusTrap(true)

  useEscapeKey(onCancel, !submitting)

  const isApprove = action === 'APPROVE'
  const isReject = action === 'REJECT'
  const label = BATCH_ACTIONS.find((a) => a.action === action)?.label ?? action
  const totalCents = statements.reduce((sum, s) => sum + s.totalDueCents, 0)

  const blocked = isApprove ? statements.filter((s) => approvalBlockersFor(s).length > 0) : []

  const canConfirm =
    !submitting &&
    statements.length > 0 &&
    blocked.length === 0 &&
    (!isApprove || (checked && password.trim().length > 0)) &&
    (!isReject || reason.trim().length > 0)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      ref={dialogRef}
      aria-label={`${label} extratos`}
    >
      <div className="w-full max-w-xl rounded-[28px] border border-border bg-card p-6 shadow-xl max-h-[90vh] overflow-y-auto">
        <h2 className="text-xl font-black text-text-base">{label}</h2>

        <p className="mt-2 text-sm text-text-muted">
          {statements.length} extrato(s), {formatCentsBRL(totalCents)} no total.
        </p>

        <ul className="mt-4 flex flex-col gap-1 rounded-2xl border border-border/60 p-3 max-h-48 overflow-y-auto">
          {statements.map((s) => (
            <li key={s.id} className="flex justify-between gap-3 text-sm">
              <span className="font-bold text-text-base">{s.establishment?.name ?? s.id}</span>
              <span className="text-text-muted">
                {s.billedTo ? formatCnpj(s.billedTo.cnpj) : 'sem CNPJ'} ·{' '}
                {formatCentsBRL(s.totalDueCents)}
              </span>
            </li>
          ))}
        </ul>

        {isApprove && (
          <>
            <p
              data-slot="irreversible-warning"
              className="mt-4 flex gap-2 rounded-2xl border border-red-400/60 bg-red-400/10 p-3 text-sm font-bold text-text-base"
            >
              <AlertTriangle size={18} className="shrink-0 text-red-500" aria-hidden="true" />
              Aprovar libera o pagamento e <strong>não pode ser desfeito</strong>.
            </p>

            {blocked.length > 0 && (
              <p
                data-slot="approval-blocked"
                className="mt-3 rounded-2xl border border-amber-400/60 bg-amber-400/10 p-3 text-sm font-bold text-text-base"
              >
                {blocked.length} extrato(s) não podem ser aprovados:{' '}
                {blocked
                  .map(
                    (s) =>
                      `${s.establishment?.name ?? s.id} (${approvalBlockersFor(s).join(', ')})`,
                  )
                  .join('; ')}
                . Tire-os da seleção para continuar.
              </p>
            )}

            <label className="mt-4 flex items-start gap-3 text-sm text-text-base">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
              />
              <span>Confirmo que conferi, em cada nota, o CNPJ faturado e o valor.</span>
            </label>

            <label className="mt-4 flex flex-col gap-1">
              <span className="text-[11px] font-black uppercase tracking-widest text-text-muted">
                Sua senha
              </span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-2xl border border-border bg-page px-4 py-3 text-sm text-text-base"
              />
            </label>
          </>
        )}

        {isReject && (
          <label className="mt-4 flex flex-col gap-1">
            <span className="text-[11px] font-black uppercase tracking-widest text-text-muted">
              Motivo da rejeição
            </span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              className="rounded-2xl border border-border bg-page px-4 py-3 text-sm text-text-base"
            />
          </label>
        )}

        {refusal && (
          <p
            data-slot="confirm-refusal"
            role="alert"
            className="mt-4 rounded-2xl border border-red-400/60 bg-red-400/10 p-3 text-sm font-bold text-red-600"
          >
            {refusal}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-2xl border border-border px-4 py-2.5 text-sm font-black text-text-base cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() =>
              onConfirm({
                reason: isReject ? reason.trim() : undefined,
                // A senha sai daqui SÓ na aprovação. Mandá-la nas outras ações
                // seria enviar um segredo que nada confere — e o servidor a
                // ignoraria, que é pior: ninguém notaria o vazamento.
                password: isApprove ? password : undefined,
              })
            }
            className="rounded-2xl bg-primary px-5 py-2.5 text-sm font-black text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting ? 'Enviando…' : label}
          </button>
        </div>
      </div>
    </div>
  )
}
