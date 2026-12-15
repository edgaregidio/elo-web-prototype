import { CameraOff } from 'lucide-react'

export type CameraFailure = 'denied' | 'not-found' | 'other'

const COPY: Record<CameraFailure, { title: string; body: string }> = {
  denied: {
    title: 'Câmera bloqueada',
    body: 'O navegador não tem permissão para usar a câmera. Clique no ícone de cadeado ao lado do endereço, libere a câmera para este site e recarregue a página.',
  },
  'not-found': {
    title: 'Nenhuma câmera encontrada',
    body: 'Não achamos uma câmera neste computador. Confira se ela está conectada e não está em uso por outro programa.',
  },
  other: {
    title: 'Não foi possível abrir a câmera',
    body: 'A câmera pode estar em uso por outro programa. Feche-o e tente de novo.',
  },
}

interface CameraPermissionDeniedProps {
  failure: CameraFailure
  canConsumeByCode: boolean
  onUseGun: () => void
}

/** Estado de câmera indisponível, com o caminho para seguir pela pistola (ou pelo código). */
export function CameraPermissionDenied({
  failure,
  canConsumeByCode,
  onUseGun,
}: CameraPermissionDeniedProps) {
  const { title, body } = COPY[failure]
  return (
    <div
      role="status"
      className="rounded-3xl border border-border bg-card p-4 sm:p-6 shadow-sm flex items-start gap-4"
    >
      <div className="w-14 h-14 rounded-full flex items-center justify-center shrink-0 bg-page text-text-muted">
        <CameraOff size={24} aria-hidden="true" />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <div>
          <h2 className="text-xl font-semibold text-text-base">{title}</h2>
          <p className="text-sm font-medium text-text-muted mt-1">{body}</p>
        </div>
        <button
          type="button"
          onClick={onUseGun}
          className="self-start min-h-11 rounded-full bg-primary text-white hover:bg-primary-hover py-3 px-6 font-semibold uppercase"
        >
          {canConsumeByCode ? 'Usar pistola ou código' : 'Usar pistola'}
        </button>
      </div>
    </div>
  )
}
