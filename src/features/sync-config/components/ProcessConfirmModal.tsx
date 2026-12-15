import { AlertTriangle, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import type { DimensionNames } from '../sync-config-labels'
import type { Narrowing, Widening } from '../sync-config-state'
import { NarrowingWarning } from './NarrowingWarning'
import { WideningWarning } from './WideningWarning'

/**
 * A confirmação explícita antes do "Processar configuração". Um clique só
 * não basta: processar muda o que sincroniza em PRODUÇÃO (o histórico de
 * desalinhamento manual citado na PP-232 — Porto de Galinhas → Gramado — é
 * o motivo).
 */
export function ProcessConfirmModal({
  onConfirm,
  onCancel,
  isProcessing,
  narrowings,
  widenings,
  names,
  baselineNote,
  isRetry = false,
  retryRejected = false,
  counterBehind = false,
  counterBehindUnreadable = false,
  unfiltered = false,
}: {
  onConfirm: () => void
  onCancel: () => void
  isProcessing: boolean
  narrowings: Narrowing[]
  widenings: Widening[]
  names: DimensionNames
  /** A ressalva quando a versão publicada não está confirmada no gav-tse. */
  baselineNote?: ReactNode
  /** Reenvio da versão publicada (o conteúdo não muda), não um rascunho novo. */
  isRetry?: boolean
  /**
   * O reenvio atende uma recusa `400` do gav-tse (`fixOrResend`): só adianta
   * se o problema foi corrigido no TSE — o modal diz isso antes.
   */
  retryRejected?: boolean
  /**
   * O contador de versões do Elo está ATRÁS do gav-tse: a versão que sair
   * daqui (reenvio ou rascunho novo) só passa depois de reposicioná-lo
   * (runbook) — o modal diz isso antes.
   */
  counterBehind?: boolean
  /**
   * ...e a versão em vigor lá é ILEGÍVEL (o `GET` fora do contrato): ainda não
   * há número para reposicionar o contador acima — o `GET` vem antes.
   */
  counterBehindUnreadable?: boolean
  /**
   * O que vai ser publicado não filtra nada (as quatro dimensões vazias = todo
   * o TSE). Confirmar aqui é o `confirmUnfiltered` que o backend exige.
   */
  unfiltered?: boolean
}) {
  useEscapeKey(onCancel, !isProcessing)

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={() => !isProcessing && onCancel()}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-config-process-title"
        className="relative w-full max-w-lg bg-card border border-border rounded-2xl p-6 shadow-2xl space-y-5 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="size-10 shrink-0 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
              <AlertTriangle size={20} />
            </div>
            <h3 id="sync-config-process-title" className="font-semibold text-lg text-text-base">
              Processar configuração?
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isProcessing}
            aria-label="Fechar"
            className="p-2 text-text-muted hover:text-text-base rounded-xl hover:bg-input transition-colors cursor-pointer disabled:opacity-45"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3 text-sm font-medium text-text-base">
          {isRetry ? (
            <p>
              Isso vai <strong>reenviar a versão publicada ao gav-tse</strong>, publicando-a de novo
              como uma versão nova de mesmo conteúdo. O conteúdo não muda; um rascunho salvo
              diferente dela não existe — senão não haveria reenvio.
            </p>
          ) : (
            <p>
              Isso vai <strong>publicar o rascunho salvo</strong> como uma nova versão e{' '}
              <strong>aplicar as mudanças no gav-tse</strong>, alterando o que sincroniza em
              produção.
            </p>
          )}
          <p className="text-text-muted">
            O envio ao gav-tse é assíncrono: acompanhe o resultado no painel de status.
          </p>
        </div>

        {isRetry && retryRejected && (
          <p
            role="alert"
            aria-label="Versão recusada"
            className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-800 dark:text-amber-300"
          >
            O gav-tse recusou esta versão. Reenviá-la só adianta se o problema já foi corrigido no
            TSE; senão, ela é recusada de novo — corrija o rascunho e processe uma versão nova.
          </p>
        )}
        {counterBehind && (
          <p
            role="alert"
            aria-label="Contador de versões"
            className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-800 dark:text-amber-300"
          >
            {counterBehindUnreadable
              ? 'O contador de versões do Elo está atrás do gav-tse, e a versão em vigor lá é ilegível (o GET saiu do contrato). Só confirme depois de o GET voltar a mostrar a versão e de reposicionar o contador acima dela (ver o runbook)'
              : 'O contador de versões do Elo está atrás do gav-tse. Só confirme depois de reposicioná-lo acima da versão em vigor lá (ver o runbook)'}
            : sem isso, o gav-tse recusa a versão {isRetry ? 'reenviada' : 'nova'} como obsoleta e
            fica mais uma versão publicada que não vale.
          </p>
        )}
        {unfiltered && (
          <p
            role="alert"
            aria-label="Filtro sem restrição"
            className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-700 dark:text-red-400"
          >
            Todas as listas estão vazias: o gav-tse passa a admitir TODO o TSE — toda empresa,
            unidade, parceiro e tipo de brinde. Confirmar publica assim mesmo.
          </p>
        )}
        <NarrowingWarning narrowings={narrowings} names={names} />
        <WideningWarning widenings={widenings} partnerNames={names.partners} />
        {baselineNote}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isProcessing}
            className="px-6 py-3 rounded-2xl border border-border bg-card hover:bg-border text-text-base font-bold cursor-pointer disabled:opacity-45"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isProcessing}
            className="px-6 py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer disabled:opacity-45"
          >
            {isProcessing ? 'Processando...' : 'Sim, processar e aplicar'}
          </button>
        </div>
      </div>
    </div>
  )
}
