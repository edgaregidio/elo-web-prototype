import { CheckCircle2, CircleDashed, PencilLine, Save } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatDateTime } from '../../../lib/format'
import type { DraftState } from '../sync-config-state'
import type { SyncConfigView } from '../types/sync-config.types'

const TONE_CLASS = {
  amber: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  blue: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400',
  green: 'border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400',
  slate: 'border-border bg-input/40 text-text-muted',
} as const

interface StateCopy {
  tone: keyof typeof TONE_CLASS
  icon: ReactNode
  title: string
  description: string
}

/**
 * Cada estado diz o que JÁ aconteceu e o que AINDA NÃO — em especial que
 * salvar não aplicou nada em produção. É o que o ticket pede: o operador
 * nunca pode confundir "salvei" com "apliquei".
 */
function copyFor(state: DraftState, view: SyncConfigView | undefined): StateCopy {
  switch (state) {
    case 'unsaved':
      return {
        tone: 'amber',
        icon: <PencilLine size={20} />,
        title: 'Alterações não salvas',
        description:
          'As mudanças desta tela ainda não foram salvas nem aplicadas. Salve o rascunho para não perdê-las.',
      }
    case 'saved':
      return {
        tone: 'blue',
        icon: <Save size={20} />,
        title: 'Rascunho salvo — ainda NÃO aplicado em produção',
        description: `Salvo${
          view?.draft ? ` em ${formatDateTime(view.draft.updatedAt)}` : ''
        }${view?.draft?.updatedBy?.name ? ` por ${view.draft.updatedBy.name}` : ''}. Nada muda no que sincroniza até você clicar em "Processar configuração" e confirmar.`,
      }
    case 'processed':
      return {
        tone: 'green',
        icon: <CheckCircle2 size={20} />,
        title: `Processado — versão ${view?.published?.version ?? '—'} publicada`,
        description:
          'A configuração da tela é a versão publicada. Veja no painel de status se o gav-tse já a aplicou.',
      }
    case 'empty':
      return {
        tone: 'slate',
        icon: <CircleDashed size={20} />,
        title: 'Nenhuma configuração salva ou processada',
        description:
          'Sem filtro, todas as empresas, unidades, parceiros e tipos de brinde sincronizam.',
      }
  }
}

export function DraftStateBanner({
  state,
  view,
}: {
  state: DraftState
  view: SyncConfigView | undefined
}) {
  const copy = copyFor(state, view)
  return (
    <div
      role="status"
      aria-label="Estado da configuração"
      data-state={state}
      className={`flex items-start gap-4 rounded-3xl border p-5 ${TONE_CLASS[copy.tone]}`}
    >
      <div className="shrink-0 mt-0.5">{copy.icon}</div>
      <div>
        <p className="text-base font-black">{copy.title}</p>
        <p className="mt-1 text-sm font-medium">{copy.description}</p>
      </div>
    </div>
  )
}
