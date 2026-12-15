import { FileText } from 'lucide-react'
import type { MouseEvent } from 'react'
import { formatDateTime } from '../../../lib/format'
import { attachmentAvailability } from '../../statements/statement-mappers'
import type { StatementAttachment } from '../../statements/types/statement.types'

/**
 * O anexo atual do extrato (PP-574), por disponibilidade no storage:
 * `PRESENT` abre em nova aba; `ABSENT` e `UNAVAILABLE` são mensagens distintas
 * ("sumiu" × "não consegui verificar agora"), e só a segunda oferece tentar de
 * novo. `null` não renderiza nada.
 *
 * `onRefresh` refaz `queryKeys.statements.detail(id)` e devolve o anexo novo. A
 * URL é pré-assinada e de vida curta: com `expiresAt` conhecido e vencido, o
 * clique refaz o detalhe ANTES de abrir. Um 403 ao abrir não é observável daqui
 * (a navegação acontece em outra aba); o detalhe também é refeito quando a
 * janela volta a ter foco.
 */
export function AttachmentLink({
  attachment,
  onRefresh,
}: {
  attachment: StatementAttachment | null
  onRefresh: () => Promise<StatementAttachment | null | undefined>
}) {
  if (!attachment) return null

  const availability = attachmentAvailability(attachment)

  if (availability === 'ABSENT') {
    return (
      <p className="text-sm font-bold text-text-muted">Arquivo não encontrado no armazenamento</p>
    )
  }

  if (availability === 'UNAVAILABLE' || attachment.error) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm font-bold text-text-muted">
          Não foi possível verificar o anexo agora
        </p>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="text-sm font-semibold text-primary cursor-pointer"
        >
          Tentar de novo
        </button>
      </div>
    )
  }

  const expired = (): boolean =>
    attachment.expiresAt !== undefined && new Date(attachment.expiresAt).getTime() <= Date.now()

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!expired()) return
    event.preventDefault()
    // A aba abre agora, dentro do gesto do clique (depois do refetch o Safari/iOS e os
    // bloqueadores tratariam como pop-up); o endereço entra quando o detalhe voltar.
    const tab = window.open('', '_blank')
    if (tab) tab.opener = null
    void onRefresh()
      .then((fresh) => {
        if (fresh?.url) {
          if (tab) tab.location.href = fresh.url
          else window.open(fresh.url, '_blank', 'noopener')
        } else {
          // Sem URL nova o card já mostra o estado real (ausente/indisponível).
          tab?.close()
        }
      })
      .catch(() => tab?.close())
  }

  const byCentral = attachment.attachedBy?.origin === 'CENTRAL'

  return (
    <div className="flex flex-col gap-1">
      <a
        href={attachment.url}
        target="_blank"
        rel="noopener"
        onClick={handleClick}
        className="inline-flex items-center gap-2 text-sm font-semibold text-primary"
      >
        <FileText size={16} aria-hidden="true" />
        Ver nota fiscal enviada
      </a>
      {(attachment.attachedAt || byCentral) && (
        <p className="text-xs font-bold text-text-muted">
          {attachment.attachedAt && `Enviada em ${formatDateTime(attachment.attachedAt)}`}
          {attachment.attachedAt && byCentral && ' · '}
          {byCentral && 'enviado pela GAV'}
        </p>
      )}
    </div>
  )
}
