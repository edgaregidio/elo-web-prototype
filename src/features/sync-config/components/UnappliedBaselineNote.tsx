import type { PushStatus } from '../sync-config-state'
import type { SyncConfigView } from '../types/sync-config.types'

/**
 * Os avisos de estreitar/alargar comparam com a versão PUBLICADA — a única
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
  if (!published || pushStatus === 'success') return null
  const applied = view?.appliedVersion ?? null

  return (
    <p
      role="note"
      aria-label="Base dos avisos não confirmada"
      className="rounded-2xl border border-border bg-input/40 px-4 py-3 text-xs font-semibold text-text-muted"
    >
      Os avisos acima comparam com a versão publicada v{published.version}, que o gav-tse ainda não
      confirma aplicada
      {applied !== null ? ` (ele informa a v${applied})` : ''}. O que sincroniza hoje pode ser outra
      configuração: confira o painel de status.
    </p>
  )
}
