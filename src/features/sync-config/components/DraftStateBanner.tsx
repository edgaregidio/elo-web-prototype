import { AlertCircle, CheckCircle2, CircleDashed, Clock, PencilLine, Save } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatDateTime } from '../../../lib/format'
import type { ScreenStatus } from '../sync-config-state'
import type { SyncConfigView } from '../types/sync-config.types'

const TONE_CLASS = {
  amber: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  blue: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400',
  green: 'border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400',
  red: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400',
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
function copyFor(view: SyncConfigView | undefined, status: ScreenStatus): StateCopy {
  const version = view?.published?.version ?? '—'
  switch (status.state) {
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
    // Processado = publicado. Se o gav-tse APLICOU é outra pergunta, e o
    // banner a responde também: verde só com o push aceito.
    case 'processed':
      if (status.appliedAhead) {
        return {
          tone: 'amber',
          icon: <AlertCircle size={20} />,
          title: `Versão ${version} publicada, mas o gav-tse informa a v${view?.appliedVersion}`,
          description:
            'O gav-tse roda uma versão mais nova que esta tela não publicou. Investigue antes de processar.',
        }
      }
      if (status.pushStatus === 'error' || status.stuck) {
        // Travado sem a versão aplicada conhecida (o gav-tse não respondeu) não
        // prova que NÃO aplicou: só que ninguém confirmou.
        const unknownApplied = status.stuck && view?.appliedVersion == null
        return {
          tone: 'red',
          icon: <AlertCircle size={20} />,
          title: unknownApplied
            ? `Versão ${version} publicada, sem confirmação de que o gav-tse a aplicou`
            : `Versão ${version} publicada, mas NÃO aplicada no gav-tse`,
          description: status.stuck
            ? status.appliedBehind
              ? 'O gav-tse aceitou o envio, mas não passou a informar esta versão. Veja o painel de status e processe novamente.'
              : 'O envio não teve resposta registrada. Veja o painel de status e processe novamente.'
            : status.pushRejected
              ? 'O gav-tse recusou esta versão. Corrija o rascunho, salve e processe uma versão nova.'
              : 'O gav-tse aceitou, mas o envio não foi confirmado. Veja o painel de status e processe novamente.',
        }
      }
      if (status.pushStatus === 'pending') {
        return {
          tone: 'blue',
          icon: <Clock size={20} />,
          title: `Processado — versão ${version} publicada, aguardando o gav-tse aplicar`,
          description:
            'O envio ao gav-tse é assíncrono. O painel de status mostra quando ele aceitar.',
        }
      }
      return {
        tone: 'green',
        icon: <CheckCircle2 size={20} />,
        title: `Processado — versão ${version} publicada e aceita pelo gav-tse`,
        description: 'A configuração da tela é a versão publicada, e o último envio foi aceito.',
      }
    case 'empty':
      return {
        tone: 'slate',
        icon: <CircleDashed size={20} />,
        title: 'Nenhuma configuração salva ou processada por esta tela',
        description:
          'O gav-tse usa hoje o filtro da configuração de ambiente, que não aparece aqui. A primeira publicação o substitui.',
      }
  }
}

export function DraftStateBanner({
  view,
  status,
}: {
  view: SyncConfigView | undefined
  /** Derivado pela tela (`deriveScreenStatus`). */
  status: ScreenStatus
}) {
  const copy = copyFor(view, status)
  return (
    <div
      role="status"
      aria-label="Estado da configuração"
      data-state={status.state}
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
