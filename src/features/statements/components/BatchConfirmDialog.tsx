import { useEffect, useRef, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { formatCentsBRL } from '../../../lib/format'
import { BATCH_ACTIONS, approvalBlockersFor, formatCnpj } from '../monthly-closing'
import type { BatchStatementAction, BilledTo } from '../types/statement.types'

/**
 * O suficiente de um extrato para confirmar uma transição — não o objeto
 * inteiro.
 *
 * `MonthlyClosing` tem `StatementListItem`; `PartnerDetails` tem o próprio
 * `MonthlyStatement` (lido de duas fontes diferentes, lista e detalhe). Os
 * dois cabem aqui sem um converter para o tipo um do outro, e é por isso que
 * este modal não importa `StatementListItem`: a página é quem sabe montar o
 * candidato a partir do que já tem.
 */
export interface ApprovalCandidate {
  id: string
  establishmentName: string
  totalDueCents: number
  billedTo?: BilledTo | null
  hasAttachment?: boolean
}

export interface ConfirmExtras {
  reason?: string
  password?: string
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

/**
 * A confirmação de uma transição de extrato — em lote ou de um só.
 *
 * **Um componente para as quatro ações, e um componente para o lote e para a
 * unidade.** A aprovação é a que exige conferência, aviso e senha; as outras
 * exigem menos. Fossem dois (ou quatro) componentes, a lista de extratos, o
 * total e a conferência existiriam em mais de um lugar e divergiriam — e o
 * requisito "a mesma conferência vale para a aprovação de um só" é exatamente
 * a afirmação de que não há duas versões desta tela. `MonthlyClosing` chama
 * isto com N candidatos; `PartnerDetails` chama com um candidato só, pela
 * mesma rota de lote (`/statements/transitions`).
 *
 * **A senha vive aqui dentro, em estado local do modal**, e é por isso que ela
 * não sobrevive a fechá-lo: desmontar o componente leva o estado junto. Guardá-la
 * na página faria o valor persistir enquanto a tela estivesse aberta.
 */
export function BatchConfirmDialog({
  action,
  statements,
  refusal,
  submitting,
  onCancel,
  onConfirm,
}: {
  action: BatchStatementAction
  statements: ApprovalCandidate[]
  refusal: string | null
  submitting: boolean
  onCancel: () => void
  onConfirm: (extra: ConfirmExtras) => void
}) {
  const [password, setPassword] = useState('')
  const [reason, setReason] = useState('')
  // Dois checkboxes, e não um só: o ticket pede duas conferências distintas
  // (CNPJ e valor), e um único "confirmo que conferi os dois" deixaria quem
  // assina a aprovação declarar ter feito a metade que não fez.
  const [checkedCnpj, setCheckedCnpj] = useState(false)
  const [checkedValue, setCheckedValue] = useState(false)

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
    (!isApprove || (checkedCnpj && checkedValue && password.trim().length > 0)) &&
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
              <span className="font-bold text-text-base">{s.establishmentName}</span>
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
              <span>
                A aprovação envia o extrato para pagamento no Zeev e{' '}
                <strong>não pode ser desfeita</strong>.
              </span>
            </p>

            {blocked.length > 0 && (
              <p
                data-slot="approval-blocked"
                className="mt-3 rounded-2xl border border-amber-400/60 bg-amber-400/10 p-3 text-sm font-bold text-text-base"
              >
                {blocked.length} extrato(s) não podem ser aprovados:{' '}
                {blocked
                  .map((s) => `${s.establishmentName} (${approvalBlockersFor(s).join(', ')})`)
                  .join('; ')}
                . Tire-os da seleção para continuar.
              </p>
            )}

            <label className="mt-4 flex items-start gap-3 text-sm text-text-base">
              <input
                type="checkbox"
                checked={checkedCnpj}
                onChange={(e) => setCheckedCnpj(e.target.checked)}
              />
              <span>
                Conferi que o CNPJ faturado de cada NF é o CNPJ da GAV configurado para o
                parceiro.
              </span>
            </label>

            <label className="mt-3 flex items-start gap-3 text-sm text-text-base">
              <input
                type="checkbox"
                checked={checkedValue}
                onChange={(e) => setCheckedValue(e.target.checked)}
              />
              <span>Conferi que o valor de cada NF é igual ao total do extrato.</span>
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
            disabled={submitting}
            onClick={onCancel}
            className="rounded-2xl border border-border px-4 py-2.5 text-sm font-black text-text-base cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
