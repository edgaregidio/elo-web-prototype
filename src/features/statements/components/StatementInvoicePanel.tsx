import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Download, Eye, FileUp, RefreshCw, Trash2 } from 'lucide-react'
import { Can } from '../../auth/components/Can'
import { usePermission } from '../../auth/hooks/use-permission'
import { notify } from '../../../components/@core/CustomToast'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { useFocusTrap } from '../../../hooks/use-focus-trap'
import { ApiError } from '../../../lib/api/api-error'
import { describeApiError } from '../../../lib/api/describe-api-error'
import { downloadBlob } from '../../../lib/download'
import { queryKeys } from '../../../lib/query/query-keys'
import { presignUpload, uploadFileToPresignedUrl } from '../../uploads/api/uploads-api'
import { attachmentAvailability } from '../statement-mappers'
import {
  attachStatementDocument,
  getStatementDetail,
  removeStatementAttachment,
  transitionStatement,
} from '../api/statements-api'
import type {
  StatementAttachment,
  StatementDetail,
  StatementStatus,
} from '../types/statement.types'

/**
 * O recorte de `StatementDetail` que o painel precisa — ver `ApprovalCandidate`
 * para o mesmo padrão.
 */
export interface StatementInvoicePanelStatement {
  id: string
  status: StatementStatus
  attachment: StatementAttachment | null
}

interface StatementInvoicePanelProps {
  statement: StatementInvoicePanelStatement
  /** Só para o nome do arquivo baixado (`NF-<parceiro>-<período>`). */
  establishmentName?: string
  period?: string
  /** Chamado depois de qualquer ação bem-sucedida, com o extrato já atualizado. */
  onChanged: (detail: StatementDetail) => void
  /**
   * Avisa quem embute o painel (um popover, um painel lateral) se um dos
   * modais internos (enviar/excluir/substituir) está aberto. Sem isto, um Esc
   * durante o upload fecha os dois ao mesmo tempo — ver `useEscapeKey` de
   * quem usa este painel.
   */
  onModalOpenChange?: (open: boolean) => void
  /**
   * Abre o envio já na montagem, se o envio é legal e quem está na tela pode
   * anexar — o atalho "Enviar NF" das janelas de fechamento (PP-68,
   * `?nf=enviar`). `onAutoSendHandled` avisa uma vez, tenha o envio aberto ou
   * não, para quem montou limpar o pedido.
   */
  openSendOnMount?: boolean
  onAutoSendHandled?: () => void
}

/** Estados em que `DELETE /statements/{id}/attachment` é legal (espelha o backend, PP-64). */
const DELETE_ELIGIBLE_STATUSES: readonly StatementStatus[] = [
  'PENDING_ATTACHMENT',
  'REJECTED',
  'SUBMITTED',
  'IN_REVIEW',
]

const EXT_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

const MAX_SIZE_BYTES = 10 * 1024 * 1024

function stateLabel(statement: StatementInvoicePanelStatement): string {
  const { attachment, status } = statement
  const availability = attachment ? attachmentAvailability(attachment) : null
  if (availability === 'UNAVAILABLE') {
    return 'Não foi possível verificar o arquivo agora'
  }
  if (availability === 'ABSENT') {
    return 'Arquivo não encontrado'
  }
  switch (status) {
    case 'PENDING_ATTACHMENT':
      return availability === 'PRESENT' ? 'NF anexada — ainda não enviada' : 'Aguardando NF'
    case 'SUBMITTED':
      return 'NF recebida'
    case 'IN_REVIEW':
      return 'Em análise'
    case 'REJECTED':
      return 'NF recusada — aguardando reenvio'
    case 'APPROVED':
      return 'Aprovada'
    case 'PAID':
      return 'Paga'
    default:
      return availability === 'PRESENT' ? 'NF anexada' : 'Sem nota fiscal'
  }
}

function urlExtension(url: string): string | null {
  try {
    const { pathname } = new URL(url)
    const match = /\.([a-zA-Z0-9]+)$/.exec(pathname)
    return match ? match[1].toLowerCase() : null
  } catch {
    return null
  }
}

function formatAttachedAt(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR')
}

type Mode = 'closed' | 'send' | 'delete' | 'replace'

/** `POST /statements/{id}/attachment` legal e ainda sem NF (a segunda é 409, PP-64). */
function isSendLegal({ status, attachment }: StatementInvoicePanelStatement): boolean {
  return (status === 'PENDING_ATTACHMENT' || status === 'REJECTED') && attachment === null
}

/**
 * Bloco "Nota fiscal" de um extrato — ver, baixar, enviar, excluir e
 * substituir (PP-67). Reutilizável: a tela de fechamento em lote (PP-73) abre
 * o mesmo componente num painel lateral, passando o mesmo recorte de extrato.
 */
export function StatementInvoicePanel({
  statement,
  establishmentName,
  period,
  onChanged,
  onModalOpenChange,
  openSendOnMount = false,
  onAutoSendHandled,
}: StatementInvoicePanelProps) {
  const queryClient = useQueryClient()
  const { hasPermission } = usePermission()
  // O mesmo gate do botão "Enviar NF" abaixo.
  const canUpload = hasPermission('canAttachFilesToGav') || hasPermission('canReviewStatements')
  // O modo inicial, não um efeito: o painel só monta com o extrato em mãos.
  const [mode, setMode] = useState<Mode>(() =>
    openSendOnMount && canUpload && isSendLegal(statement) ? 'send' : 'closed',
  )
  const autoSendHandled = useRef(false)
  useEffect(() => {
    if (!openSendOnMount || autoSendHandled.current) return
    autoSendHandled.current = true
    onAutoSendHandled?.()
  }, [openSendOnMount, onAutoSendHandled])
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [deleteReason, setDeleteReason] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isResubmitting, setIsResubmitting] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Um só diálogo por vez (delete/replace ou send são mutuamente exclusivos),
  // então um único trap serve aos dois blocos de modal abaixo. `mode` como
  // segunda chave: `active` continua `true` quando passa de `replace` para
  // `send` (dois `<div>` distintos sob o mesmo `dialogRef`), e sem a chave o
  // efeito não reroda para prender o foco no novo nó.
  const dialogRef = useFocusTrap(mode !== 'closed', mode)

  useEffect(() => {
    onModalOpenChange?.(mode !== 'closed')
    // O cleanup cobre o desmonte (popover/painel pai fechando com um modal
    // interno ainda aberto) — sem isto, `onModalOpenChange(false)` nunca
    // dispara e quem embute o painel ficaria com o Esc suprimido para sempre.
    return () => onModalOpenChange?.(false)
  }, [mode, onModalOpenChange])

  const { attachment, status } = statement
  const hasKey = attachment !== null
  const deleteLegal = hasKey && DELETE_ELIGIBLE_STATUSES.includes(status)
  const postLegal = status === 'PENDING_ATTACHMENT' || status === 'REJECTED'
  const canSend = isSendLegal(statement)
  // O anexo foi gravado mas o extrato nunca chegou a `SUBMIT` — ex.: a chamada
  // de envio falhou depois do `attachStatementDocument`. Sem este botão, a
  // única saída era excluir e subir o arquivo de novo. Só com o arquivo de
  // fato no bucket: sem ele, o `SUBMIT` mandaria para análise uma NF que
  // ninguém consegue abrir.
  const availability = attachment ? attachmentAvailability(attachment) : null
  const canResubmit = postLegal && availability === 'PRESENT'
  const canReplace = deleteLegal
  const canDelete = deleteLegal
  const canViewOrDownload = availability === 'PRESENT'
  // O storage não respondeu (PP-62): nem "Ver" nem "Baixar" — não há URL —,
  // mas também não é "arquivo não encontrado". Oferece só consultar de novo.
  const storageUnavailable = availability === 'UNAVAILABLE'

  const closeModals = () => {
    setMode('closed')
    setFile(null)
    setFileError(null)
    setDeleteReason('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  useEscapeKey(closeModals, mode !== 'closed' && !isSubmitting)

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
  }

  const handleRetryCheck = async () => {
    setIsRetrying(true)
    try {
      onChanged(await getStatementDetail(statement.id))
    } catch {
      notify.error('Erro ao consultar a nota fiscal', 'Tente novamente em instantes.')
    } finally {
      setIsRetrying(false)
    }
  }

  const resolveFreshUrl = async (): Promise<string | null> => {
    try {
      const detail = await getStatementDetail(statement.id)
      onChanged(detail)
      return detail.attachment?.url ?? null
    } catch {
      notify.error('Erro ao obter o documento da fatura')
      return null
    }
  }

  const handleView = async () => {
    // A aba abre AINDA no clique, antes do `await`: aberta depois da rede, o
    // bloqueador de pop-up (Safari sempre; os outros se a resposta demorar)
    // a descarta. A URL entra quando chega.
    const tab = window.open('', '_blank')
    if (tab) tab.opener = null
    const url = await resolveFreshUrl()
    if (!url) {
      tab?.close()
      notify.error('Documento indisponível', 'A URL pré-assinada não foi retornada.')
      return
    }
    if (tab) tab.location.href = url
    else window.open(url, '_blank')
  }

  const handleDownload = async () => {
    const url = await resolveFreshUrl()
    if (!url) {
      notify.error('Documento indisponível', 'A URL pré-assinada não foi retornada.')
      return
    }
    try {
      const response = await fetch(url)
      // `fetch` não lança em 403/404 — um XML de erro do S3 seria salvo como
      // um ".pdf" corrompido sem isto, e sem toast nenhum avisando.
      if (!response.ok) {
        throw new Error(`download respondeu ${response.status}`)
      }
      const blob = await response.blob()
      const ext = EXT_BY_MIME[blob.type] ?? urlExtension(url) ?? 'pdf'
      const name = `NF-${establishmentName ?? 'extrato'}-${period ?? statement.id}.${ext}`
      downloadBlob(blob, name)
    } catch {
      notify.error('Falha ao baixar o arquivo', 'Tente novamente em instantes.')
    }
  }

  const validateFile = (candidate: File): string | null => {
    // `in` aceitaria `candidate.type === 'constructor'` (herdado de
    // `Object.prototype`) como um formato válido — `hasOwnProperty` não.
    if (!Object.prototype.hasOwnProperty.call(EXT_BY_MIME, candidate.type)) {
      return 'Formato não aceito'
    }
    if (candidate.size > MAX_SIZE_BYTES) return 'Arquivo maior que 10 MB'
    return null
  }

  const handleFileChange = (candidate: File | null) => {
    setFile(candidate)
    setFileError(candidate ? validateFile(candidate) : null)
  }

  const describeAttachError = (err: unknown) =>
    describeApiError(err, {
      byCode: {
        STATEMENT_ATTACHMENT_FORBIDDEN: 'Seu usuário não pode enviar NF',
        STATEMENT_ATTACHMENT_EXISTS:
          'Já existe uma NF neste extrato; exclua-a antes de enviar outra',
      },
      byStatus: {
        403: 'Seu usuário não pode enviar NF',
      },
      fallback: 'Falha ao enviar o arquivo; tente de novo',
    })

  const handleSend = async () => {
    if (!file || fileError) return
    setIsSubmitting(true)
    let attached = false
    try {
      const presign = await presignUpload({
        kind: 'STATEMENT_ATTACHMENT',
        statementId: statement.id,
        contentType: file.type,
        sizeBytes: file.size,
      })
      await uploadFileToPresignedUrl(presign.url, file)
      await attachStatementDocument(statement.id, { key: presign.key })
      attached = true
      const submitted = await transitionStatement(statement.id, { action: 'SUBMIT' })
      // `refresh()` antes de `onChanged`: quem embute o painel funde este
      // `StatementDetail` de volta no cache DA LISTA (`PartnerDetails.
      // mergeStatementDetail`, `MonthlyClosing.handleNfChanged`) de propósito,
      // pra linha refletir SEM esperar o refetch que a invalidação dispara em
      // paralelo — por isso o patch precisa ser o último a escrever.
      await refresh()
      onChanged(submitted)
      notify.success('NF enviada', "O extrato está em 'NF recebida'.")
      closeModals()
    } catch (err) {
      // O anexo já foi gravado no servidor (`POST` não reverte); só o
      // `SUBMIT` falhou. Sem isto, a tela continuaria mostrando "Aguardando
      // NF" com o botão de enviar, como se nada tivesse sido salvo.
      if (attached) {
        await refresh()
        await resolveFreshUrl()
        notify.error(
          'NF salva, mas não enviada para análise',
          'O documento já está anexado; tente enviar de novo em instantes.',
        )
        closeModals()
        return
      }
      const isExists = err instanceof ApiError && err.code === 'STATEMENT_ATTACHMENT_EXISTS'
      notify.error('Erro ao enviar a NF', describeAttachError(err))
      if (isExists) {
        await resolveFreshUrl()
        closeModals()
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  /** O botão que `canResubmit` libera — o anexo já está gravado, só o `SUBMIT` falhou antes. */
  const handleResubmit = async () => {
    setIsResubmitting(true)
    try {
      const submitted = await transitionStatement(statement.id, { action: 'SUBMIT' })
      // Mesma ordem dos outros handlers: o refetch primeiro, e a resposta da
      // ação por último, para ela não ser sobrescrita por uma leitura velha.
      await refresh()
      onChanged(submitted)
      notify.success('NF enviada', "O extrato está em 'NF recebida'.")
    } catch (err) {
      notify.error('Erro ao enviar a NF', describeAttachError(err))
    } finally {
      setIsResubmitting(false)
    }
  }

  const describeDeleteError = (err: unknown) =>
    describeApiError(err, {
      byStatus: {
        403: 'Seu usuário não pode excluir NF',
        409: 'O status do extrato mudou; atualize a página',
      },
      fallback: 'Não foi possível excluir a NF. Tente novamente.',
    })

  const handleConfirmDelete = async () => {
    const goingToReplace = mode === 'replace'
    setIsSubmitting(true)
    try {
      const reason = deleteReason.trim() ? deleteReason.trim() : undefined
      const updated = await removeStatementAttachment(statement.id, { reason })
      // Mesma ordem de `handleSend`: `onChanged` é quem faz a linha refletir
      // sem esperar o refetch, então entra DEPOIS do `refresh()`.
      await refresh()
      onChanged(updated)
      if (goingToReplace) {
        notify.success('NF excluída', 'Envie o novo documento.')
        setMode('send')
        setDeleteReason('')
      } else {
        notify.success('NF excluída')
        closeModals()
      }
    } catch (err) {
      notify.error('Erro ao excluir a NF', describeDeleteError(err))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="rounded-2xl border border-border/70 bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h4 className="text-xs font-semibold uppercase text-text-base">Nota fiscal</h4>
          <p className="text-[11px] font-medium text-text-muted">{stateLabel(statement)}</p>
          {availability === 'PRESENT' && attachment?.attachedBy && attachment.attachedAt && (
            <p className="text-[10px] font-medium text-text-muted mt-0.5">
              Anexada por {attachment.attachedBy.name ?? attachment.attachedBy.id} (
              {attachment.attachedBy.origin === 'PARTNER' ? 'parceiro' : 'central'}) em{' '}
              {formatAttachedAt(attachment.attachedAt)}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {storageUnavailable && (
            <button
              type="button"
              onClick={() => void handleRetryCheck()}
              disabled={isRetrying}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold uppercase text-text-base hover:bg-surface transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RefreshCw size={14} /> {isRetrying ? 'Consultando...' : 'Tentar novamente'}
            </button>
          )}
          {canViewOrDownload && (
            <>
              <button
                type="button"
                onClick={handleView}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold uppercase text-white hover:bg-primary-hover transition-all cursor-pointer"
              >
                <Eye size={14} /> Ver NF
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold uppercase text-text-base hover:bg-surface transition-all cursor-pointer"
              >
                <Download size={14} /> Baixar
              </button>
            </>
          )}

          {/* Anexar é `canAttachFilesToGav`, não `canReviewStatements` —
              quem revisa não necessariamente deveria poder enviar/substituir
              o documento, e vice-versa. Aceita qualquer uma das duas por
              ora, até existir um perfil que combine só uma delas na prática. */}
          <Can perform={['canAttachFilesToGav', 'canReviewStatements']}>
            <>
              {canSend && (
                <button
                  type="button"
                  onClick={() => setMode('send')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold uppercase text-white hover:bg-amber-600 transition-all cursor-pointer"
                >
                  <FileUp size={14} /> Enviar NF
                </button>
              )}
              {canResubmit && (
                <button
                  type="button"
                  onClick={() => void handleResubmit()}
                  disabled={isResubmitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold uppercase text-white hover:bg-amber-600 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <FileUp size={14} /> {isResubmitting ? 'Enviando...' : 'Enviar para análise'}
                </button>
              )}
              {canReplace && (
                <button
                  type="button"
                  onClick={() => setMode('replace')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold uppercase text-text-base hover:bg-surface transition-all cursor-pointer"
                >
                  <RefreshCw size={14} /> Substituir
                </button>
              )}
            </>
          </Can>

          {/* Excluir fica só em `canReviewStatements`, de propósito: é uma
              decisão de revisão (reverter o extrato), não um simples anexar —
              avaliar se também cabe em `canAttachFilesToGav` é discussão em
              aberto, não decidida aqui. */}
          <Can perform="canReviewStatements">
            <>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => setMode('delete')}
                  aria-label="Excluir NF"
                  className="inline-flex items-center justify-center rounded-xl border border-red-400/60 p-2 text-red-500 hover:bg-red-400/10 transition-all cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </>
          </Can>
        </div>
      </div>

      {(mode === 'delete' || mode === 'replace') && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) closeModals()
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm bg-card border border-border rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-semibold text-text-base">
              {mode === 'replace' ? 'Substituir Nota Fiscal' : 'Excluir Nota Fiscal'}
            </h3>
            <p className="text-sm text-text-muted">
              {mode === 'replace'
                ? 'Para substituir, a NF atual é excluída e você envia a nova em seguida.'
                : `Excluir a NF${period ? ` de ${period}` : ''}? O parceiro poderá enviar outra pelo app, ou você pela web.`}
              {mode === 'delete' && (status === 'SUBMITTED' || status === 'IN_REVIEW') && (
                <> O extrato volta para "Aguardando NF".</>
              )}
            </p>
            {mode === 'delete' && (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  Motivo (opcional)
                </span>
                <textarea
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  rows={2}
                  className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text-base"
                />
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModals}
                disabled={isSubmitting}
                className="rounded-xl border border-border px-4 py-2 text-xs font-semibold uppercase text-text-base cursor-pointer disabled:opacity-45"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isSubmitting}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold uppercase text-white cursor-pointer disabled:opacity-45"
              >
                {isSubmitting ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {mode === 'send' && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) closeModals()
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm bg-card border border-border rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-semibold text-text-base">
              {status === 'REJECTED' ? 'Reenviar Nota Fiscal' : 'Enviar Nota Fiscal'}
            </h3>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              className="text-sm text-text-base"
            />
            {fileError && (
              <p role="alert" className="text-xs font-bold text-red-600">
                {fileError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModals}
                disabled={isSubmitting}
                className="rounded-xl border border-border px-4 py-2 text-xs font-semibold uppercase text-text-base cursor-pointer disabled:opacity-45"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSend}
                disabled={!file || !!fileError || isSubmitting}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold uppercase text-white cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Enviando NF...' : 'Enviar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
