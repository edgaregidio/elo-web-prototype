import { RefreshCw } from 'lucide-react'
import { StatusBadge, type BadgeTone } from '../../../components/list/StatusBadge'
import { formatDateTime } from '../../../lib/format'
import { UNCONFIRMED_PREFIX, type PushStatus, type ScreenStatus } from '../sync-config-state'
import type { SyncConfigView } from '../types/sync-config.types'

const PUSH_BADGE: Record<PushStatus, { tone: BadgeTone; label: string }> = {
  success: { tone: 'green', label: 'Sucesso' },
  pending: { tone: 'amber', label: 'Pendente' },
  error: { tone: 'red', label: 'Erro' },
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 border-b border-border last:border-0">
      <dt className="text-xs font-bold uppercase tracking-wider text-text-muted">{label}</dt>
      <dd className="text-sm font-bold text-text-base text-right">{children}</dd>
    </div>
  )
}

/**
 * O resultado do último "Processar": a versão publicada, o desfecho do push
 * ao gav-tse e a versão que o gav-tse diz ter aplicada. As duas versões são
 * mostradas lado a lado porque a divergência entre elas é exatamente o
 * desalinhamento que esta epic existe para tornar visível.
 */
export function SyncStatusPanel({
  view,
  status,
  staleSince,
  onRefresh,
  isRefreshing,
}: {
  view: SyncConfigView | undefined
  /** Derivado pela tela (`deriveScreenStatus`): banner, painel e botões leem a mesma coisa. */
  status: ScreenStatus
  /** A última recarga falhou: o painel mostra dados desta hora (ISO). */
  staleSince: string | null
  onRefresh: () => void
  isRefreshing: boolean
}) {
  const { pushStatus, stuck, appliedBehind, awaitingPush } = status
  const push = view?.lastPush ?? null
  const published = view?.published ?? null
  // Detalhes da linha de push só quando ela é DA versão publicada: a de uma
  // versão anterior (com o seu erro antigo) não descreve o estado atual.
  const currentPush = status.pushForPublished ? push : null
  const applied = view?.appliedVersion ?? null
  // Com o gav-tse numa versão mais nova, o parágrafo próprio abaixo explica;
  // a caixa de "recusou"/"não conferido" contradiria a orientação de investigar.
  const pushError =
    pushStatus === 'error' && !status.appliedAhead ? (currentPush?.error ?? null) : null
  const unconfirmed = status.pushUnconfirmed

  return (
    <section
      aria-labelledby="sync-config-status-title"
      className="rounded-3xl border border-border bg-card p-6 shadow-sm space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="sync-config-status-title"
          className="text-lg font-black uppercase tracking-tighter text-text-base"
        >
          Status do processamento
        </h2>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          aria-label="Atualizar status"
          className="p-2 rounded-xl text-text-muted hover:text-primary hover:bg-primary/10 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} />
        </button>
      </div>

      <dl>
        <Row label="Último processamento">
          {stuck ? (
            // Pendente há tempo demais não é "aguarde": é o mesmo vermelho do banner.
            <StatusBadge tone="red" label="Travado" />
          ) : pushStatus ? (
            <StatusBadge {...PUSH_BADGE[pushStatus]} />
          ) : (
            <span className="text-text-muted">Nunca processado</span>
          )}
        </Row>
        {currentPush && <Row label="Versão enviada">v{currentPush.version}</Row>}
        {currentPush && <Row label="Solicitado em">{formatDateTime(currentPush.requestedAt)}</Row>}
        {currentPush?.acceptedAt && (
          <Row label="Aceito em">{formatDateTime(currentPush.acceptedAt)}</Row>
        )}
        <Row label="Versão publicada">
          {published ? (
            <>
              v{published.version}
              <span className="block text-xs font-medium text-text-muted">
                {formatDateTime(published.publishedAt)}
                {published.publishedBy?.name ? ` · ${published.publishedBy.name}` : ''}
              </span>
            </>
          ) : (
            '—'
          )}
        </Row>
        <Row label="Aplicada no gav-tse">
          {applied !== null ? `v${applied}` : <span className="text-text-muted">Desconhecida</span>}
        </Row>
      </dl>

      {pushStatus === 'pending' && !stuck && (
        <p className="text-xs font-semibold text-amber-600">
          {awaitingPush
            ? `Aguardando o envio da versão v${published?.version} ao gav-tse.`
            : appliedBehind
              ? `Envio aceito; o gav-tse ainda informa a v${applied}, não a v${published?.version}.`
              : 'O push ao gav-tse é assíncrono: aguardando a resposta.'}{' '}
          Este painel se atualiza sozinho.
        </p>
      )}

      {stuck && (
        <p className="text-xs font-semibold text-red-600">
          {appliedBehind
            ? `O gav-tse aceitou o envio da v${published?.version}, mas continua informando a v${applied}.`
            : awaitingPush
              ? `O envio da v${published?.version} não teve resposta registrada.`
              : `O gav-tse não respondeu ao envio da v${published?.version}.`}{' '}
          Pendente há tempo demais: o painel parou de se atualizar sozinho. Verifique o envio,
          atualize, ou processe novamente.
        </p>
      )}

      {pushError && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-3">
          <p className="text-xs font-black text-red-600">
            {unconfirmed
              ? 'O gav-tse aceitou, mas a conferência não confirmou a versão aplicada. Processe novamente para repetir o envio.'
              : 'O gav-tse recusou a configuração. Corrija o rascunho e processe uma versão nova: reenviar a mesma seria recusado de novo.'}
          </p>
          {/* O texto de origem é a única pista do que o gav-tse recusou; fica
              recolhido, como diagnóstico para o superadmin, não como mensagem. */}
          <details className="mt-2">
            <summary className="cursor-pointer text-[11px] font-bold text-red-600/80">
              Detalhe técnico
            </summary>
            <p className="mt-1 break-words font-mono text-[11px] text-red-600/80">
              {unconfirmed ? pushError.slice(UNCONFIRMED_PREFIX.length).trim() : pushError}
            </p>
          </details>
        </div>
      )}

      {status.appliedAhead && (
        <p className="text-xs font-semibold text-red-600">
          O gav-tse informa a v{applied}, mais nova que a v{published?.version} publicada por esta
          tela: ele roda uma configuração que não saiu daqui. Investigue antes de processar.
        </p>
      )}

      {staleSince && (
        <p className="text-xs font-semibold text-red-600">
          A última atualização falhou: os dados acima são de {formatDateTime(staleSince)} e podem
          estar desatualizados.
        </p>
      )}
    </section>
  )
}
