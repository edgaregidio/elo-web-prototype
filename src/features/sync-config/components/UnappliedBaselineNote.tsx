import type { PushStatus } from '../sync-config-state'
import type { SyncConfigView } from '../types/sync-config.types'

/**
 * A ressalva sobre a BASE dos avisos de estreitar/alargar.
 *
 * Os avisos comparam com a versão PUBLICADA — a única
 * cujo documento a tela tem. Se o gav-tse não a confirma aplicada (recusou,
 * travou, não conferiu, ou informa outra), o que roda de fato pode ser outra
 * configuração, e um "nada muda" pode estar errado. Dizer isso é melhor do
 * que um aviso ausente parecer uma garantia.
 */
export function UnappliedBaselineNote({
  view,
  pushStatus,
}: {
  view: SyncConfigView | undefined
  pushStatus: PushStatus | null
}) {
  const published = view?.published
  if (!published) {
    // Primeira publicação: não há versão anterior com que comparar, e o que
    // o gav-tse usa hoje (configuração de ambiente) esta tela não conhece.
    return (
      <p
        role="note"
        aria-label="Primeira publicação"
        className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-800 dark:text-amber-300"
      >
        Nenhuma versão foi publicada por esta tela ainda: a primeira SUBSTITUI o filtro que o
        gav-tse usa hoje, que não aparece aqui. Confira cada lista — vazia quer dizer TODOS.
      </p>
    )
  }
  // Sucesso já implica versão aplicada igual à publicada ou desconhecida
  // (`derivePushStatus`): a base dos avisos é o que roda.
  if (pushStatus === 'success') return null
  const applied = view?.appliedVersion ?? null

  return (
    <p
      role="note"
      aria-label="Base dos avisos não confirmada"
      className="rounded-2xl border border-border bg-input/40 px-4 py-3 text-xs font-semibold text-text-muted"
    >
      Os avisos de estreitar e alargar — e a falta deles — comparam com a versão publicada v
      {published.version}, que o gav-tse ainda não confirma aplicada
      {applied !== null ? ` (ele informa a v${applied})` : ''}. O que sincroniza hoje pode ser outra
      configuração: confira o painel de status.
    </p>
  )
}
