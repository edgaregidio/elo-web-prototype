import { useId, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Ban, X } from 'lucide-react'
import { notify } from '../../../components/@core/CustomToast'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { queryKeys } from '../../../lib/query/query-keys'
import { describeCancelVoucherError } from '../cancel-voucher-error'
import { cancelVoucher } from '../api/vouchers-api'
import type { Voucher } from '../types/voucher.types'
import { ApiError } from '../../../lib/api/api-error'

const REASON_MIN_LENGTH = 10
const REASON_MAX_LENGTH = 500

/**
 * Cancelamento avulso de um voucher (PP-131/PP-448): motivo obrigatório,
 * sem reemissão — trocar por outro voucher é o fluxo de "Trocar" da emissão
 * (`replaceVoucherId`), não este modal.
 */
export function CancelVoucherModal({
  voucher,
  onClose,
  onCancelled,
}: {
  voucher: Voucher
  onClose: () => void
  onCancelled?: (voucher: Voucher) => void
}) {
  const queryClient = useQueryClient()
  const [reason, setReason] = useState('')
  const inputId = useId()
  const trimmedLength = [...reason.trim()].length
  const valid = trimmedLength >= REASON_MIN_LENGTH && trimmedLength <= REASON_MAX_LENGTH
  // `all` cobre listas, totais, detalhe (id e código) e linha do tempo.
  const refreshVoucherViews = async () => {
    // Em paralelo: a lista de ativos do beneficiário (aviso de troca) não
    // espera o refetch de todas as telas de voucher.
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.vouchers.all }),
      voucher.beneficiary?.id
        ? queryClient.invalidateQueries({
            queryKey: queryKeys.beneficiaries.activeVouchers(voucher.beneficiary.id),
          })
        : Promise.resolve(),
      // Os números do Início (resumo, série, aging) contam vouchers por status:
      // sem isso, voltar ao Início mostra o cancelado ainda como disponível.
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.reports.all }),
    ])
  }
  const mutation = useMutation({
    mutationFn: cancelVoucher,
    // O erro é tratado aqui (toast com a mensagem do código); sem a flag o
    // default global do MutationCache também dispara e o toast dobra (CLAUDE.md).
    meta: { skipGlobalErrorToast: true },
    onSuccess: (cancelled) => {
      // Não promete aviso: o e-mail depende da flag voucherCancelledEmail e do
      // contato do beneficiário.
      notify.success('Voucher cancelado', 'O cancelamento foi registrado.')
      // Fecha sem esperar o refetch: o cancelamento já foi gravado, e um
      // endpoint lento não pode deixar o modal travado em "Cancelando...".
      // O detalhe aberto (por id ou por código) ganha o voucher cancelado já,
      // sem esperar o refetch: senão a tela mostraria o voucher ativo com
      // "Cancelar" clicável até o GET voltar. A API responde o POST com o
      // mesmo shape do GET do detalhe (beneficiaryTseId incluído); mescla em
      // vez de substituir só por defesa contra uma API mais antiga.
      // Pela chave da tela, sem caixa: /vouchers/k7m2qx abre o mesmo voucher
      // que K7M2QX (a API normaliza o código).
      const ids = new Set(
        [cancelled.id, cancelled.code].filter(Boolean).map((k) => String(k).toUpperCase()),
      )
      queryClient.setQueriesData<Voucher>(
        {
          predicate: ({ queryKey }) =>
            queryKey[0] === queryKeys.vouchers.all[0] &&
            queryKey[1] === 'detail' &&
            ids.has(String(queryKey[2]).toUpperCase()),
        },
        (old) => (old ? { ...old, ...cancelled } : old),
      )
      void refreshVoucherViews()
      onCancelled?.(cancelled)
      onClose()
    },
    onError: (err) => {
      notify.error('Erro ao cancelar', describeCancelVoucherError(err))
      // 409: o voucher mudou desde que a página carregou. Recarrega o detalhe
      // e os ativos do beneficiário sem esperar (um endpoint lento não pode
      // travar o modal em "pendente"). Se o estado novo é final (cancelado,
      // consumido, fora do prazo), fecha: insistir daria o mesmo 409.
      // VOUCHER_IN_USE (reserva no balcão) é temporário: o modal fica aberto
      // com o motivo digitado, para tentar de novo.
      if (err instanceof ApiError && err.status === 409) {
        void refreshVoucherViews()
        if (err.code !== 'VOUCHER_IN_USE') onClose()
      }
    },
  })

  useEscapeKey(onClose, !mutation.isPending)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (mutation.isPending || !valid) return
          mutation.mutate({ voucherId: voucher.id, reason: reason.trim() })
        }}
        className="w-full max-w-md bg-card border border-border rounded-3xl p-6 shadow-2xl space-y-5 animate-in zoom-in-95"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-2xl bg-red-500/10 text-red-600 flex items-center justify-center">
              <Ban size={20} />
            </div>
            <div>
              <h3 className="font-black text-lg text-text-base">Cancelar Voucher</h3>
              <p className="text-xs text-text-muted font-medium">
                Código: <span className="font-mono font-bold text-primary">{voucher.code}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={mutation.isPending}
            aria-label="Fechar"
            className="p-2 text-text-muted hover:text-text-base rounded-xl hover:bg-input transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-xs font-semibold text-text-muted">
          Este cancelamento é restrito e sem reemissão. Para substituir por outro voucher, use
          "Trocar" na emissão de um novo.
        </p>

        <div>
          <label
            htmlFor={inputId}
            className="block text-xs font-bold text-text-muted mb-1 uppercase tracking-wider"
          >
            Motivo do cancelamento
          </label>
          <textarea
            id={inputId}
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={REASON_MAX_LENGTH}
            placeholder="Por que este voucher está sendo cancelado..."
            className="w-full bg-input border border-border rounded-xl py-3 px-4 outline-none focus:border-primary text-sm text-text-base placeholder:text-text-muted/40 resize-none"
          />
          <p className="text-[11px] text-text-muted mt-1">
            Mínimo {REASON_MIN_LENGTH} caracteres ({trimmedLength}/{REASON_MAX_LENGTH}).
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={mutation.isPending}
            className="disabled:opacity-50 px-5 py-2.5 rounded-xl border border-border text-sm font-bold text-text-muted hover:bg-input transition-colors cursor-pointer"
          >
            Voltar
          </button>
          <button
            type="submit"
            disabled={mutation.isPending || !valid}
            className="px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-black transition-colors flex items-center gap-2 cursor-pointer shadow-lg shadow-red-600/20 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {mutation.isPending ? 'Cancelando...' : 'Cancelar voucher'}
          </button>
        </div>
      </form>
    </div>
  )
}
