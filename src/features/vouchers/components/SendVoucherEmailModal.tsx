import { useId, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Mail, X } from 'lucide-react'
import { notify } from '../../../components/@core/CustomToast'
import { isReportedGlobally } from '../../../lib/errors'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { sendVoucherEmail } from '../api/vouchers-api'
import type { Voucher } from '../types/voucher.types'

/**
 * O que mostrar em "Destinatário padrão". A chave `email` só vem no
 * GET /vouchers/{idOrCode} para quem pode ver o contato (Pagana/GAV com
 * canIssueVouchers); a lista e os outros perfis nunca a recebem. Chave
 * AUSENTE é "não divulgado", não "sem e-mail" — afirmar que não existe seria
 * falso. Só `null`/vazio diz que o beneficiário não tem e-mail.
 */
type RecipientState = 'undisclosed' | 'none' | 'known'

function recipientState(beneficiary: Voucher['beneficiary']): RecipientState {
  const email = beneficiary?.email
  if (email === undefined) return 'undisclosed'
  if (email === null || email.trim() === '') return 'none'
  return 'known'
}

function defaultRecipientLabel(beneficiary: Voucher['beneficiary']): string {
  switch (recipientState(beneficiary)) {
    // Não sabemos se existe — não dá para afirmar nem negar.
    case 'undisclosed':
      return 'O e-mail cadastrado, se houver'
    case 'none':
      return 'Nenhum e-mail cadastrado'
    case 'known':
      return beneficiary?.email ?? ''
  }
}

/**
 * O placeholder do e-mail alternativo acompanha o destinatário padrão: sem
 * e-mail cadastrado, "deixe em branco" contradiria "Nenhum e-mail cadastrado"
 * (a API recusaria com BENEFICIARY_HAS_NO_EMAIL); não divulgado, não dá para
 * prometer que existe um cadastrado.
 */
function overridePlaceholder(beneficiary: Voucher['beneficiary']): string {
  return recipientState(beneficiary) === 'none'
    ? 'Informe um e-mail'
    : recipientState(beneficiary) === 'undisclosed'
      ? 'Deixe em branco para usar o e-mail cadastrado, se houver'
      : 'Deixe em branco para usar o e-mail cadastrado'
}

/** Envio do ticket por e-mail — o mesmo modal na lista e na página de detalhe. */
export function SendVoucherEmailModal({
  voucher,
  onClose,
  onSent,
}: {
  voucher: Voucher
  onClose: () => void
  /** Chamado após o 202, antes de fechar — quem mostra "Envios" agenda as recargas. */
  onSent?: () => void
}) {
  const queryClient = useQueryClient()
  const [overrideEmail, setOverrideEmail] = useState('')
  const inputId = useId()
  // Sem e-mail cadastrado, o campo deixa de ser alternativo: sem ele a API
  // recusa (BENEFICIARY_HAS_NO_EMAIL), então o rótulo não diz "opcional" e o
  // envio só habilita com algo digitado.
  const required = recipientState(voucher.beneficiary) === 'none'
  const missingRequired = required && overrideEmail.trim() === ''
  useEscapeKey(onClose)

  const sendEmailMutation = useMutation({
    mutationFn: sendVoucherEmail,
    // O erro é tratado aqui; sem a flag o default global do MutationCache
    // também dispara e o toast dobra (CLAUDE.md).
    meta: { skipGlobalErrorToast: true },
    onSuccess: (_data, variables) => {
      const codeOrId = voucher?.code || variables.voucherId.slice(0, 8)
      // A rota é 202: o envio foi aceito, não feito. O registro em "Envios"
      // é gravado pelo worker depois — daí "em instantes", e não "enviado".
      notify.success(
        'Envio solicitado',
        `O envio do voucher ${codeOrId} foi solicitado e aparece em "Envios" (no detalhe do voucher) em instantes.`,
      )
      // Recarga imediata (barata; às vezes o worker já gravou). As atrasadas
      // ficam com quem mostra a seção (`onSent`), porque este modal desmonta.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.vouchers.notifications(voucher.id),
      })
      // O toast, a recarga e o `onSent` valem mesmo com a instância fechada:
      // o envio aconteceu. O fechamento é desta instância e fica no `mutate`.
      onSent?.()
    },
    onError: (err) => {
      // Rede/5xx: o banner global já avisou (o mesmo corte de `notifyApiError`).
      if (isReportedGlobally(err)) return
      notify.error(
        'Erro no envio',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            BENEFICIARY_HAS_NO_EMAIL:
              'O beneficiário não possui e-mail cadastrado. Informe um e-mail alternativo.',
            VOUCHER_NOT_RENDERABLE:
              'Este voucher não está em um status que permite envio (somente ISSUED ou AVAILABLE).',
          },
          byStatus: {
            403: 'Seu usuário não tem permissão para enviar este voucher.',
            404: 'Este voucher não existe mais. Atualize a lista.',
          },
          fallback: 'Não foi possível enviar o e-mail do voucher.',
        }),
      )
    },
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (sendEmailMutation.isPending || missingRequired) return
          // Só o e-mail DIGITADO vai como `email` (override). Mandar o cadastrado
          // aqui gravaria o envio como REQUEST_OVERRIDE sem ninguém pedir e
          // fixaria um endereço que a API já resolve sozinha pelo beneficiário.
          sendEmailMutation.mutate(
            {
              voucherId: voucher.id,
              email: overrideEmail.trim() || undefined,
            },
            // Callback do `mutate`, não do `useMutation`: o TanStack Query v5
            // só o chama com o observer ainda inscrito, ou seja, com esta
            // instância montada. Fechada antes do 202 (Cancelar/X/Esc, ou a
            // página já abriu outro modal), ela não fecha o modal de outra
            // abertura. O StrictMode reinscreve o observer no re-mount.
            { onSuccess: () => onClose() },
          )
        }}
        className="w-full max-w-md bg-card border border-border rounded-3xl p-6 shadow-2xl space-y-5 animate-in zoom-in-95"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <Mail size={20} />
            </div>
            <div>
              <h3 className="font-black text-lg text-text-base">Enviar Voucher por E-mail</h3>
              <p className="text-xs text-text-muted font-medium">
                Código: <span className="font-mono font-bold text-primary">{voucher.code}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onClose()}
            aria-label="Fechar"
            className="p-2 text-text-muted hover:text-text-base rounded-xl hover:bg-input transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <p className="block text-xs font-bold text-text-muted mb-1 uppercase tracking-wider">
              Beneficiário
            </p>
            <p className="text-sm font-bold text-text-base">
              {voucher.beneficiary?.name ?? voucher.beneficiaryName ?? '—'}
            </p>
          </div>

          <div>
            <p className="block text-xs font-bold text-text-muted mb-1 uppercase tracking-wider">
              Destinatário padrão
            </p>
            <p className="text-sm font-bold text-text-base">
              {defaultRecipientLabel(voucher.beneficiary)}
            </p>
          </div>

          <div>
            <label
              htmlFor={inputId}
              className="block text-xs font-bold text-text-muted mb-1 uppercase tracking-wider"
            >
              {required ? 'E-mail do destinatário' : 'E-mail alternativo (opcional)'}
            </label>
            <input
              id={inputId}
              type="email"
              required={required}
              value={overrideEmail}
              onChange={(e) => setOverrideEmail(e.target.value)}
              placeholder={overridePlaceholder(voucher.beneficiary)}
              className="w-full bg-input border border-border rounded-xl py-3 px-4 outline-none focus:border-primary text-sm text-text-base placeholder:text-text-muted/40"
            />
            <p className="text-[11px] text-text-muted mt-1">
              Se informado, o ticket será enviado temporariamente para este endereço.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => onClose()}
            className="px-5 py-2.5 rounded-xl border border-border text-sm font-bold text-text-muted hover:bg-input transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={sendEmailMutation.isPending || missingRequired}
            className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-black transition-colors flex items-center gap-2 cursor-pointer shadow-lg shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {sendEmailMutation.isPending ? 'Enviando...' : 'Confirmar Envio'}
          </button>
        </div>
      </form>
    </div>
  )
}
