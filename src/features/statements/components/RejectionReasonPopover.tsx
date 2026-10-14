import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react'
import { MessageSquareWarning } from 'lucide-react'
import { formatDateTime } from '../../../lib/format'
import type { StatementRejection } from '../monthly-closing'

/**
 * O motivo da rejeição, ao lado do status na lista do Fechamento (PP-339).
 *
 * Um BOTÃO que abre um painel, e não um `title`: a dica de ferramenta só existe
 * para o mouse — não aparece no toque nem no foco do teclado, e corta um texto
 * longo. O `Popover` do Headless UI abre no clique, no toque e com Enter/Espaço,
 * fecha com Esc e devolve o foco ao botão.
 *
 * O painel é ancorado fora da célula, então o texto quebra à vontade sem
 * alargar a coluna de status nem a altura da linha.
 */
export function RejectionReasonPopover({
  rejection,
  subject,
}: {
  rejection: StatementRejection
  /** De quem é o extrato — entra no nome acessível do botão, um por linha. */
  subject: string
}) {
  const author = [
    rejection.rejectedByName ? `por ${rejection.rejectedByName}` : null,
    rejection.rejectedAt ? `em ${formatDateTime(rejection.rejectedAt)}` : null,
  ].filter(Boolean)

  return (
    <Popover className="inline-flex">
      <PopoverButton
        aria-label={`Motivo da rejeição de ${subject}`}
        title="Ver o motivo da rejeição"
        className="rounded-lg border border-red-500/30 p-1 text-red-600 transition-colors hover:bg-red-500/10 cursor-pointer"
      >
        <MessageSquareWarning size={14} aria-hidden="true" />
      </PopoverButton>
      <PopoverPanel
        anchor="bottom start"
        data-slot="rejection-reason"
        className="z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] max-h-80 overflow-y-auto rounded-2xl border border-border bg-card p-4 text-left shadow-xl"
      >
        <p className="text-[11px] font-black uppercase tracking-widest text-text-muted">
          Motivo da rejeição
        </p>
        <p className="mt-2 text-sm text-text-base whitespace-pre-wrap break-words">
          {rejection.reason}
        </p>
        {author.length > 0 && (
          <p data-slot="rejection-author" className="mt-3 text-xs font-bold text-text-muted">
            Rejeitado {author.join(' ')}
          </p>
        )}
      </PopoverPanel>
    </Popover>
  )
}
