import type {
  SyncConfigPushStatus,
  SyncConfigRemote,
  SyncConfigView,
} from '../types/sync-config.types'

/**
 * A ressalva sobre a BASE dos avisos de estreitar/alargar.
 *
 * Os avisos comparam com a versão PUBLICADA — a única
 * cujo documento a tela tem. Se o gav-tse não a confirma (recusou, travou,
 * não conferiu, obsoleta, ou informa outra), o que roda de fato pode ser
 * outra configuração, e um "nada muda" pode estar errado. Dizer isso é
 * melhor do que um aviso ausente parecer uma garantia.
 */
export function UnappliedBaselineNote({
  view,
  remote,
  pushStatus,
}: {
  view: SyncConfigView | undefined
  remote: SyncConfigRemote | null
  pushStatus: SyncConfigPushStatus | null
}) {
  const published = view?.published
  if (!published && remote?.filter) {
    // PP-345: a tela abriu no filtro EM VIGOR lá (`baselineDocument`). Os
    // avisos ainda comparam com a publicada — que não existe —, mas as listas
    // são o que roda hoje.
    return (
      <p
        role="note"
        aria-label="Primeira publicação"
        className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-800 dark:text-amber-300"
      >
        Nenhuma versão foi publicada por esta tela ainda: a primeira SUBSTITUI o filtro que o
        gav-tse usa hoje — o que as listas acima mostram, lido ao vivo
        {remote.source === 'secret' ? ' da configuração de ambiente' : ''}. Confira cada lista —
        vazia quer dizer TODOS.
      </p>
    )
  }
  if (!published) {
    // Primeira publicação sem a leitura do filtro de lá (gav-tse inalcançável,
    // lendo, ou documento ilegível): a tela abre vazia e não sabe o que vigora.
    return (
      <p
        role="note"
        aria-label="Primeira publicação"
        className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-800 dark:text-amber-300"
      >
        Nenhuma versão foi publicada por esta tela ainda: a primeira SUBSTITUI o filtro que o
        gav-tse usa hoje, que não foi possível ler aqui. Confira cada lista — vazia quer dizer
        TODOS.
      </p>
    )
  }
  // A leitura ao vivo diz que a publicada vigora lá; ou o push foi confirmado
  // e ela não diz o contrário: a base dos avisos é o que roda. `remote` vem
  // pareado com `view` (`liveReadFor`); a versão conferida aqui é defesa.
  if (remote?.matchesPublished === true && remote.version === published.version) return null
  if (pushStatus === 'CONFIRMED' && remote?.matchesPublished !== false) return null
  const applied = remote?.version ?? null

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
