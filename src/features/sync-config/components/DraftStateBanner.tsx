import { AlertCircle, CheckCircle2, CircleDashed, Clock, PencilLine, Save } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatDateTime } from '../../../lib/format'
import { useUserLabel } from '../hooks/use-user-label'
import { hasBackfillCaveat, type ScreenStatus } from '../sync-config-state'
import type { SyncConfigRemote, SyncConfigView } from '../types/sync-config.types'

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
 * O que o gav-tse usa antes da primeira publicação desta tela — afirmado só
 * quando a leitura ao vivo o diz.
 */
function emptyDescription(remote: SyncConfigRemote | null, status: ScreenStatus): string {
  // Um documento já aceito lá (v≥1, ou `database` de versão ilegível): o
  // secret está fora de cena, e o painel de status diz o contador atrás.
  if (status.counterBehindUnreadable) {
    return 'O gav-tse já tem em vigor um filtro enviado a ele, que não saiu desta tela e cuja versão não se conseguiu ler. Veja no painel de status o que fazer antes da primeira publicação.'
  }
  if (status.counterBehind) {
    return `O gav-tse já tem em vigor a v${remote?.version}, que não saiu desta tela e não aparece aqui. Veja no painel de status o que fazer antes da primeira publicação.`
  }
  // O filtro de ambiente é o que o gav-tse devolve como versão 0 (`source: secret`).
  if (remote?.version === 0) {
    return 'O gav-tse usa hoje o filtro da configuração de ambiente, que não aparece aqui. A primeira publicação o substitui.'
  }
  // Sem a leitura ao vivo (inalcançável, lendo, de outra publicação), não se
  // sabe qual dos dois: nada é afirmado.
  return 'O gav-tse usa hoje um filtro que não aparece aqui — o da configuração de ambiente, se nenhum outro lhe foi enviado. A primeira publicação o substitui.'
}

/**
 * Cada estado diz o que JÁ aconteceu e o que AINDA NÃO — em especial que
 * salvar não aplicou nada em produção. É o que o ticket pede: o operador
 * nunca pode confundir "salvei" com "apliquei".
 */
function copyFor(
  view: SyncConfigView | undefined,
  remote: SyncConfigRemote | null,
  status: ScreenStatus,
  savedBy: string | undefined,
): StateCopy {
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
    case 'saved': {
      const savedAt = view?.draft?.updatedAt
      return {
        tone: 'blue',
        icon: <Save size={20} />,
        title: 'Rascunho salvo — ainda NÃO aplicado em produção',
        description: `Salvo${savedAt ? ` em ${formatDateTime(savedAt)}` : ''}${
          savedBy ? ` por ${savedBy}` : ''
        }. Nada muda no que sincroniza até você clicar em "Processar configuração" e confirmar.`,
      }
    }
    // Processado = publicado. Se o gav-tse APLICOU é outra pergunta, e o
    // banner a responde também, pelo status do push que o backend dá: verde
    // só com o push confirmado.
    case 'processed':
      if (status.appliedAhead) {
        return {
          tone: 'amber',
          icon: <AlertCircle size={20} />,
          title: `Versão ${version} publicada, mas o gav-tse informa a v${remote?.version}`,
          description:
            'O gav-tse roda uma versão mais nova que esta tela não publicou: o contador de versões do Elo está atrás. Veja no painel de status o que fazer antes de processar.',
        }
      }
      if (status.stuck) {
        // Sem resposta registrada não prova que o gav-tse NÃO aplicou: só que
        // ninguém confirmou — a não ser que ele diga que roda outra coisa.
        return {
          tone: 'red',
          icon: <AlertCircle size={20} />,
          title:
            remote?.matchesPublished === false
              ? `Versão ${version} publicada, mas NÃO aplicada no gav-tse`
              : `Versão ${version} publicada, sem confirmação de que o gav-tse a aplicou`,
          description:
            'O envio não teve resposta registrada. Veja o painel de status e processe novamente.',
        }
      }
      // O que fazer depende do caso (`status.recovery`), e o painel de status
      // o diz: aqui, só o desfecho — um "processe novamente" genérico seria
      // errado justamente nos casos em que o backend manda não reprocessar.
      switch (status.pushStatus) {
        case 'REJECTED':
          return {
            tone: 'red',
            icon: <AlertCircle size={20} />,
            title: `Versão ${version} publicada, mas NÃO aplicada no gav-tse`,
            description: 'O gav-tse recusou esta versão. Veja no painel de status o que fazer.',
          }
        case 'UNCONFIRMED':
          if (status.verifiedLive) {
            return {
              tone: 'green',
              icon: <CheckCircle2 size={20} />,
              title: `Processado — versão ${version} publicada e em vigor no gav-tse`,
              description: hasBackfillCaveat(view?.push)
                ? 'A conferência do envio não conseguiu ler o gav-tse, mas a leitura atual mostra esta versão, com este conteúdo, em vigor — com uma ressalva sobre o backfill: veja o painel de status.'
                : 'A conferência do envio não conseguiu ler o gav-tse, mas a leitura atual mostra esta versão, com este conteúdo, em vigor.',
            }
          }
          return {
            tone: 'red',
            icon: <AlertCircle size={20} />,
            title: `Versão ${version} publicada, sem confirmação de que o gav-tse a aplicou`,
            description:
              'O gav-tse aceitou, mas o envio não foi confirmado. Veja no painel de status o que fazer.',
          }
        case 'STALE':
          return {
            tone: 'red',
            icon: <AlertCircle size={20} />,
            title: `Versão ${version} publicada, mas o gav-tse a recusou como obsoleta`,
            description: 'Lá vigora outra versão. Veja no painel de status o que fazer.',
          }
        case 'PENDING':
          return {
            tone: 'blue',
            icon: <Clock size={20} />,
            title: `Processado — versão ${version} publicada, aguardando o gav-tse aplicar`,
            description:
              'O envio ao gav-tse é assíncrono. O painel de status mostra quando ele aceitar.',
          }
      }
      if (status.remoteDivergent) {
        return {
          tone: 'amber',
          icon: <AlertCircle size={20} />,
          title: `Versão ${version} publicada e aceita, mas o gav-tse informa outra configuração`,
          description:
            'O envio foi confirmado, mas a leitura atual do gav-tse mostra outro filtro em vigor. Veja o painel de status.',
        }
      }
      return {
        tone: 'green',
        icon: <CheckCircle2 size={20} />,
        title: `Processado — versão ${version} publicada e aceita pelo gav-tse`,
        description: hasBackfillCaveat(view?.push)
          ? 'A configuração da tela é a versão publicada, e o gav-tse confirmou o envio — com uma ressalva sobre o backfill: veja o painel de status.'
          : 'A configuração da tela é a versão publicada, e o gav-tse confirmou o envio.',
      }
    case 'inherited':
      return {
        tone: 'slate',
        icon: <CircleDashed size={20} />,
        title: 'Vigente no gav-tse, ainda não publicado por esta tela',
        description:
          remote?.source === 'secret'
            ? 'As listas abaixo são o filtro que o gav-tse usa hoje, vindo da configuração de ambiente. Nada foi salvo nem publicado daqui: a primeira publicação o substitui — confira cada lista antes.'
            : 'As listas abaixo são o filtro que o gav-tse usa hoje. Nada foi salvo nem publicado daqui: a primeira publicação o substitui — confira cada lista antes.',
      }
    case 'empty':
      return {
        tone: 'slate',
        icon: <CircleDashed size={20} />,
        title: 'Nenhuma configuração salva ou processada por esta tela',
        description: emptyDescription(remote, status),
      }
  }
}

export function DraftStateBanner({
  view,
  remote,
  status,
}: {
  view: SyncConfigView | undefined
  /** A leitura ao vivo do gav-tse PAREADA com `view` (`liveReadFor`), se houver. */
  remote: SyncConfigRemote | null
  /** Derivado pela tela (`deriveScreenStatus`). */
  status: ScreenStatus
}) {
  // A API manda só o UUID de quem salvou: o nome, quando dá para ler.
  const savedBy = useUserLabel(status.state === 'saved' ? view?.draft?.updatedBy : null)
  const copy = copyFor(view, remote, status, savedBy)
  return (
    <div
      role="status"
      aria-label="Estado da configuração"
      data-state={status.state}
      className={`flex items-start gap-4 rounded-3xl border p-5 ${TONE_CLASS[copy.tone]}`}
    >
      <div className="shrink-0 mt-0.5">{copy.icon}</div>
      <div>
        <p className="text-base font-semibold">{copy.title}</p>
        <p className="mt-1 text-sm font-medium">{copy.description}</p>
      </div>
    </div>
  )
}
