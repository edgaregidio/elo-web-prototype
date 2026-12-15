import { RefreshCw } from 'lucide-react'
import { StatusBadge, type BadgeTone } from '../../../components/list/StatusBadge'
import { formatDateTime } from '../../../lib/format'
import { isIsoDate } from '../iso-timestamp'
import { useUserLabel } from '../hooks/use-user-label'
import { hasBackfillCaveat, type PushRecovery, type ScreenStatus } from '../sync-config-state'
import type {
  SyncConfigPushStatus,
  SyncConfigRemote,
  SyncConfigView,
} from '../types/sync-config.types'

/** O selo de cada status do push, como o backend o dá (`NEVER_PUBLISHED` não tem selo). */
const PUSH_BADGE: Record<
  Exclude<SyncConfigPushStatus, 'NEVER_PUBLISHED'>,
  { tone: BadgeTone; label: string }
> = {
  CONFIRMED: { tone: 'green', label: 'Sucesso' },
  PENDING: { tone: 'amber', label: 'Pendente' },
  UNCONFIRMED: { tone: 'red', label: 'Não confirmado' },
  REJECTED: { tone: 'red', label: 'Recusado' },
  STALE: { tone: 'red', label: 'Obsoleto' },
}

/** O desfecho, em uma frase. */
const PUSH_OUTCOME: Partial<Record<SyncConfigPushStatus, string>> = {
  UNCONFIRMED: 'O gav-tse aceitou, mas a conferência não confirmou a versão aplicada.',
  REJECTED: 'O gav-tse recusou a configuração.',
  STALE: 'O gav-tse respondeu que esta versão é obsoleta: lá vigora outra.',
}

/** O que fazer, pelo conserto que o backend documenta para o caso (ver `pushRecovery`). */
const RECOVERY_ADVICE: Record<Exclude<PushRecovery, 'resend' | null>, string> = {
  resendAfterCounter:
    'O contador de versões do Elo está atrás do gav-tse: reposicione-o (ver o runbook) e só então processe novamente para reenviá-la — antes disso, o gav-tse recusa de novo.',
  fixOrResend:
    'Corrija o rascunho e processe uma versão nova; se o problema foi corrigido no TSE (o rascunho não muda), processe novamente para reenviá-la.',
  fixDraft:
    'Corrija (ou estreite) o rascunho e processe uma versão nova: reenviar a mesma seria recusado de novo.',
  investigate:
    'A causa está do lado do gav-tse (veja o detalhe técnico e o runbook): processar de novo não resolve, só publicaria outra versão igual.',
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
 * Um instante que o gav-tse informa (repassado verbatim, sem formato
 * garantido): formatado só quando é um carimbo ISO de verdade, senão o texto
 * como veio — nunca "Invalid Date", nem uma data inventada pelo `Date.parse`
 * (que lê `"1"` como 2001 e `"2024"` como 1º de janeiro).
 */
function formatRemoteInstant(value: string): string {
  return isIsoDate(value) ? formatDateTime(value) : value
}

/** A versão em vigor no gav-tse, pela leitura ao vivo — ou o porquê de não se saber. */
function RemoteVersion({
  remote,
  remoteFailed,
  remoteOutOfStep,
}: {
  remote: SyncConfigRemote | null
  remoteFailed: boolean
  remoteOutOfStep: boolean
}) {
  if (remote?.refreshing) return <span className="text-text-muted">Consultando...</span>
  if (remote && remote.version !== null) {
    return (
      <>
        v{remote.version}
        <span className="block text-xs font-medium text-text-muted">
          {remote.appliedAt
            ? `Valendo desde ${formatRemoteInstant(remote.appliedAt)}`
            : 'Recebida; ainda não passou a valer'}
        </span>
      </>
    )
  }
  // O diagnóstico do backend (`remote.error`) — a rota de leitura que falta,
  // a versão ilegível, a falha da chamada — vai recolhido, como o do push.
  const why =
    remote?.reachable === false
      ? 'O gav-tse não respondeu à leitura.'
      : remote?.present === false
        ? 'O gav-tse não tem a rota de leitura (404).'
        : remote?.reachable === true
          ? 'O gav-tse devolveu uma versão ilegível.'
          : remoteFailed
            ? 'Não foi possível consultar o gav-tse.'
            : remoteOutOfStep
              ? 'A última leitura é de outra versão publicada; atualizando.'
              : null
  return (
    <>
      <span className="text-text-muted">Desconhecida</span>
      {why && <span className="block text-xs font-medium text-text-muted">{why}</span>}
      {remote?.error && (
        <details className="mt-1 text-left">
          <summary className="cursor-pointer text-[11px] font-bold text-text-muted">
            Detalhe técnico
          </summary>
          <span className="mt-1 block break-words font-mono text-[11px] font-medium text-text-muted">
            {remote.error}
          </span>
        </details>
      )}
    </>
  )
}

/**
 * O resultado do último "Processar": a versão publicada, o desfecho do push
 * ao gav-tse (o status que o backend registra) e a versão que o gav-tse diz
 * ter em vigor (leitura ao vivo, `GET /sync-config/status`). As duas versões
 * são mostradas lado a lado porque a divergência entre elas é exatamente o
 * desalinhamento que esta epic existe para tornar visível.
 */
export function SyncStatusPanel({
  view,
  remote,
  remoteFailed,
  remoteOutOfStep,
  status,
  staleSince,
  onRefresh,
  isRefreshing,
}: {
  view: SyncConfigView | undefined
  /** A leitura ao vivo do gav-tse PAREADA com `view` (`liveReadFor`), se houver. */
  remote: SyncConfigRemote | null
  /** A leitura ao vivo mais recente falhou. */
  remoteFailed: boolean
  /**
   * Há leitura ao vivo, mas de outra publicação que a desta tela (ver
   * `liveReadFor`): `remote` é nulo até as duas consultas se alcançarem.
   */
  remoteOutOfStep: boolean
  /** Derivado pela tela (`deriveScreenStatus`): banner, painel e botões leem a mesma coisa. */
  status: ScreenStatus
  /** A última recarga falhou: o painel mostra dados desta hora (ISO). */
  staleSince: string | null
  onRefresh: () => void
  isRefreshing: boolean
}) {
  const { pushStatus, stuck } = status
  const push = view?.push ?? null
  const published = view?.published ?? null
  const publishedBy = useUserLabel(published?.publishedBy)
  const outcome = pushStatus ? PUSH_OUTCOME[pushStatus] : undefined
  // Com o gav-tse numa versão mais nova, o parágrafo próprio abaixo já diz o
  // conserto do contador. Uma recusa do DOCUMENTO continua com o seu conselho
  // (e o detalhe técnico): o documento também é o problema.
  const advice =
    status.recovery &&
    status.recovery !== 'resend' &&
    !(status.appliedAhead && status.recovery === 'resendAfterCounter')
      ? RECOVERY_ADVICE[status.recovery]
      : null
  // A conferência só não leu, e a leitura ao vivo mostra a publicada em vigor:
  // não é problema — vai como nota, com o detalhe técnico ao alcance.
  const problem =
    outcome && !status.verifiedLive ? (advice ? `${outcome} ${advice}` : outcome) : undefined
  const backfillJobs = push?.backfillJobs.length ?? 0

  return (
    <section
      aria-labelledby="sync-config-status-title"
      className="rounded-3xl border border-border bg-card p-6 shadow-sm space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="sync-config-status-title"
          className="text-lg font-semibold uppercase tracking-tighter text-text-base"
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
          ) : status.verifiedLive ? (
            <StatusBadge tone="green" label="Em vigor (leitura ao vivo)" />
          ) : pushStatus && pushStatus !== 'NEVER_PUBLISHED' ? (
            <StatusBadge {...PUSH_BADGE[pushStatus]} />
          ) : (
            <span className="text-text-muted">Nunca processado</span>
          )}
        </Row>
        {push?.requestedAt && push.version !== null && (
          <Row label="Versão enviada">v{push.version}</Row>
        )}
        {push?.requestedAt && <Row label="Solicitado em">{formatDateTime(push.requestedAt)}</Row>}
        {push?.acceptedAt && <Row label="Aceito em">{formatDateTime(push.acceptedAt)}</Row>}
        {backfillJobs > 0 && <Row label="Jobs de backfill">{backfillJobs}</Row>}
        <Row label="Versão publicada">
          {published ? (
            <>
              v{published.version}
              <span className="block text-xs font-medium text-text-muted">
                {formatDateTime(published.publishedAt)}
                {publishedBy ? ` · ${publishedBy}` : ''}
              </span>
            </>
          ) : (
            '—'
          )}
        </Row>
        <Row label="Aplicada no gav-tse">
          <RemoteVersion
            remote={remote}
            remoteFailed={remoteFailed}
            remoteOutOfStep={remoteOutOfStep}
          />
        </Row>
      </dl>

      {pushStatus === 'PENDING' && !stuck && (
        <p className="text-xs font-semibold text-amber-600">
          Aguardando o envio da versão v{published?.version} ao gav-tse. Este painel se atualiza
          sozinho.
        </p>
      )}

      {stuck && (
        <p className="text-xs font-semibold text-red-600">
          O envio da v{published?.version} não teve resposta registrada. Pendente há tempo demais
          (pode ter ido para a fila de falhas): o painel parou de se atualizar sozinho. Verifique o
          envio, atualize, ou processe novamente para reenviá-la.
        </p>
      )}

      {problem && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-3">
          <p className="text-xs font-semibold text-red-600">{problem}</p>
          {/* O texto de origem é a única pista do que aconteceu lá; fica
              recolhido, como diagnóstico para o superadmin, não como mensagem. */}
          {push?.error && (
            <details className="mt-2">
              <summary className="cursor-pointer text-[11px] font-bold text-red-600/80">
                Detalhe técnico
              </summary>
              <p className="mt-1 break-words font-mono text-[11px] text-red-600/80">{push.error}</p>
            </details>
          )}
        </div>
      )}

      {/* Aceito, mas com ressalva (os `backfillJobs` desconhecidos ou perdidos
          — num 202 ilegível, ou num aceite reconhecido num 409): o backend diz
          como conferir o backfill, e só o detalhe tem isso. Num UNCONFIRMED a
          nota vem junto do motivo — e fica também quando a leitura ao vivo
          resolve o motivo (`verifiedLive`). O detalhe só vai aqui quando
          nenhuma outra caixa o mostra (o CONFIRMED). */}
      {push && hasBackfillCaveat(push) && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
            O gav-tse aceitou a v{push.version}, mas os jobs de backfill desse envio não são
            conhecidos. Se a versão alargou o filtro, confira se o backfill começou — o detalhe
            técnico do envio, neste painel, diz como (e o runbook).
          </p>
          {pushStatus === 'CONFIRMED' && (
            <details className="mt-2">
              <summary className="cursor-pointer text-[11px] font-bold text-amber-700/80 dark:text-amber-400/80">
                Detalhe técnico
              </summary>
              <p className="mt-1 break-words font-mono text-[11px] text-amber-700/80 dark:text-amber-400/80">
                {push.error}
              </p>
            </details>
          )}
        </div>
      )}

      {status.verifiedLive && (
        <div className="rounded-xl border border-border bg-input/40 p-3">
          <p className="text-xs font-semibold text-text-muted">
            O gav-tse aceitou a v{published?.version}, e a conferência logo depois não conseguiu
            lê-lo; a leitura atual mostra esta versão, com este conteúdo, em vigor lá.
          </p>
          {push?.error && (
            <details className="mt-2">
              <summary className="cursor-pointer text-[11px] font-bold text-text-muted">
                Detalhe técnico
              </summary>
              <p className="mt-1 break-words font-mono text-[11px] text-text-muted">{push.error}</p>
            </details>
          )}
        </div>
      )}

      {status.appliedAhead && (
        <p className="text-xs font-semibold text-red-600">
          O gav-tse informa a v{remote?.version}, mais nova que a v{published?.version} publicada
          por esta tela: ele roda uma configuração que não saiu daqui, e o contador de versões do
          Elo está atrás do dele. Reposicione o contador acima da v{remote?.version} (ver o runbook)
          antes de processar — sem isso, o gav-tse recusa como obsoleta qualquer versão que sair
          daqui.
        </p>
      )}

      {!published &&
        status.counterBehind &&
        (status.counterBehindUnreadable ? (
          // `database` de versão ilegível (`counterBehindUnreadable`): um
          // documento aceito lá é sempre v≥1, mas qual, a leitura não diz — e,
          // no runbook, versão ilegível é o contrato do GET, não o contador.
          <p className="text-xs font-semibold text-red-600">
            Nenhuma versão foi publicada por esta tela, mas o gav-tse já tem em vigor um filtro
            enviado a ele, de versão que o GET devolve ilegível (fora do contrato — ver o detalhe
            técnico acima): o contador de versões do Elo está atrás do dele, e ainda não há número
            para reposicioná-lo. Resolva o GET com o time do gav-tse e, com a versão legível,
            reposicione o contador acima dela (ver o runbook) antes de processar — sem isso, o
            gav-tse recusa a primeira versão como obsoleta.
          </p>
        ) : (
          <p className="text-xs font-semibold text-red-600">
            Nenhuma versão foi publicada por esta tela, mas o gav-tse já tem a v{remote?.version} em
            vigor: o contador de versões do Elo está atrás do dele. Reposicione o contador acima da
            v{remote?.version} (ver o runbook) antes de processar — sem isso, o gav-tse recusa a
            primeira versão como obsoleta.
          </p>
        ))}

      {!status.appliedAhead && status.remoteDivergent && pushStatus === 'CONFIRMED' && (
        <p className="text-xs font-semibold text-amber-600">
          {remote?.version != null && remote.version === published?.version
            ? `O gav-tse informa a v${remote.version} com um conteúdo diferente do publicado por esta tela.`
            : `O gav-tse informa ${remote?.version != null ? `a v${remote.version}` : 'outro filtro'}, não a v${published?.version} publicada por esta tela.`}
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
