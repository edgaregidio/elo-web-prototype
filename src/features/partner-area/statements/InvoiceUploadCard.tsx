import { useRef, useState } from 'react'
import { Loader2, Upload } from 'lucide-react'
import { usePermission } from '../../auth/hooks/use-permission'
import { attachmentAvailability } from '../../statements/statement-mappers'
import type { StatementDetail } from '../../statements/types/statement.types'
import {
  STATEMENT_ATTACHMENT_ACCEPT,
  validateStatementAttachment,
} from '../../uploads/statement-attachment'
import { ATTACH_REQUIRES_ADMIN } from './restriction-texts'
import { UploadProgress } from './UploadProgress'
import { useStatementUpload } from './use-statement-upload'

const STAGE_LABELS = {
  idle: '',
  presigning: 'Preparando o envio…',
  uploading: 'Enviando o arquivo…',
  attaching: 'Anexando ao extrato…',
  submitting: 'Enviando o extrato…',
} as const

/**
 * O envio da nota fiscal do extrato: arquivo + "Enviar nota fiscal" em
 * `PENDING_ATTACHMENT` (PP-575) e "Corrigir e enviar" em `REJECTED` (PP-576,
 * com a confirmação "O arquivo anterior será substituído."). Só com
 * `canAttachFilesToGav`; sem a flag fica o texto de restrição, sem botão nem
 * campo. O botão e o campo ficam desabilitados durante o envio.
 *
 * O motivo da recusa e o link do anexo anterior são da página e continuam na
 * tela até o detalhe voltar como `SUBMITTED`.
 */
export function InvoiceUploadCard({
  statement,
}: {
  statement: Pick<StatementDetail, 'id' | 'status' | 'attachment'>
}) {
  const { can } = usePermission()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const resend = statement.status === 'REJECTED'
  const upload = useStatementUpload(statement.id, {
    // Em `REJECTED` o anexo gravado é o RECUSADO; só em `PENDING_ATTACHMENT` ele
    // quer dizer "gravado, falta o SUBMIT".
    hasAttachment:
      !resend &&
      statement.attachment !== null &&
      attachmentAvailability(statement.attachment) !== 'ABSENT',
    resend,
  })

  if (statement.status !== 'PENDING_ATTACHMENT' && !resend) return null
  if (!can('canAttachFilesToGav')) {
    return (
      <p role="note" className="text-sm font-bold text-text-muted">
        {ATTACH_REQUIRES_ADMIN}
      </p>
    )
  }

  const error = fileError ?? upload.error

  const handleChange = (selected: File | null) => {
    setFile(null)
    setFileError(null)
    upload.clearError()
    setConfirming(false)
    if (!selected) return
    const validation = validateStatementAttachment(selected)
    if (!validation.ok) {
      setFileError(validation.message)
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    setFile(selected)
  }

  return (
    <section
      aria-labelledby="invoice-upload-title"
      className="flex flex-col gap-3 rounded-3xl border border-border bg-card/40 p-5"
    >
      <h2
        id="invoice-upload-title"
        className="text-[11px] font-semibold uppercase tracking-wider text-text-muted"
      >
        Nota fiscal
      </h2>

      {upload.attachedPending && !upload.isPending && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-bold text-text-base">Anexo gravado, envio pendente</p>
          <button
            type="button"
            onClick={upload.retrySubmit}
            className="text-sm font-semibold text-primary cursor-pointer"
          >
            Repetir envio
          </button>
        </div>
      )}

      <label className="flex flex-col gap-1 text-sm font-bold text-text-base">
        Arquivo da nota fiscal (PDF, JPG, PNG ou WEBP, até 10 MB)
        <input
          ref={inputRef}
          type="file"
          accept={STATEMENT_ATTACHMENT_ACCEPT}
          disabled={upload.isPending}
          onChange={(event) => handleChange(event.target.files?.[0] ?? null)}
        />
      </label>

      {upload.isPending && (
        <div className="flex flex-col gap-2">
          <p role="status" className="text-sm font-bold text-text-muted">
            {STAGE_LABELS[upload.stage]}
          </p>
          {upload.stage === 'uploading' && (
            <UploadProgress percent={upload.progress} label="Envio da nota fiscal" />
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-bold text-red-500">
          {error}
        </p>
      )}

      {confirming && !upload.isPending && (
        <div
          role="group"
          aria-label="Confirmar reenvio"
          className="flex flex-wrap items-center gap-3"
        >
          <p className="text-sm font-bold text-text-base">O arquivo anterior será substituído.</p>
          <button
            type="button"
            onClick={() => {
              setConfirming(false)
              if (file) upload.upload(file)
            }}
            className="text-sm font-semibold text-primary cursor-pointer"
          >
            Confirmar envio
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="text-sm font-semibold text-text-muted cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      )}

      <button
        type="button"
        disabled={!file || upload.isPending || confirming}
        onClick={() => {
          if (!file) return
          if (resend) setConfirming(true)
          else upload.upload(file)
        }}
        className="inline-flex items-center gap-2 self-start rounded-2xl bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
      >
        {upload.isPending ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <Upload size={16} aria-hidden="true" />
        )}
        {resend ? 'Corrigir e enviar' : 'Enviar nota fiscal'}
      </button>
    </section>
  )
}
