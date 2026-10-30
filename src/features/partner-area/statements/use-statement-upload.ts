import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { notify } from '../../../components/@core/CustomToast'
import { normalizeError } from '../../../lib/errors/normalizeError'
import { queryKeys } from '../../../lib/query/query-keys'
import { presignUpload, uploadFileToPresignedUrl } from '../../uploads/api/uploads-api'
import { validateStatementAttachment } from '../../uploads/statement-attachment'
import { attachStatementDocument, transitionStatement } from '../../statements/api/statements-api'
import type { StatementDetail } from '../../statements/types/statement.types'

export type UploadStage = 'idle' | 'presigning' | 'uploading' | 'attaching' | 'submitting'

/** `upload: null` = só repetir o `SUBMIT`, com o anexo já gravado. */
type UploadVariables = { upload: { file: File; contentType: string } | null }

/**
 * O envio da nota fiscal do extrato (PP-575): presign (`statementId` no corpo)
 * → PUT com progresso → attach → `SUBMIT`, nessa ordem, um arquivo por vez.
 *
 * Tipo, tamanho e arquivo vazio são recusados ANTES de qualquer chamada
 * (`upload` devolve a mensagem em `error` sem tocar na rede). Se o
 * attach passou e o `SUBMIT` falhou, `attachedPending` fica ligado e
 * `retrySubmit` repete só o `SUBMIT` — sem reenviar o arquivo. O erro é mostrado
 * pela tela (`meta.skipGlobalErrorToast`), com a mensagem segura de
 * `normalizeError`.
 *
 * `resend` (extrato `REJECTED`, PP-576) só troca o texto do toast: o fluxo é o
 * mesmo e o servidor substitui o anexo anterior.
 *
 * Sucesso grava o `StatementDetail` devolvido em `statements.detail(id)` e
 * invalida as LISTAS de extratos (a linha do mês mudou de estado). Um 409
 * `STATEMENT_ILLEGAL_TRANSITION` (outra pessoa já moveu o extrato) refaz o
 * detalhe.
 */
export function useStatementUpload(
  statementId: string,
  options: { hasAttachment?: boolean; resend?: boolean } = {},
) {
  const queryClient = useQueryClient()
  const [stage, setStage] = useState<UploadStage>('idle')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [attached, setAttached] = useState(false)
  const mutation = useMutation<StatementDetail, unknown, UploadVariables>({
    mutationFn: async ({ upload }) => {
      if (upload) {
        const { file, contentType } = upload
        setAttached(false)
        setProgress(0)

        setStage('presigning')
        const presign = await presignUpload({
          kind: 'STATEMENT_ATTACHMENT',
          contentType,
          sizeBytes: file.size,
          statementId,
        })

        setStage('uploading')
        await uploadFileToPresignedUrl(presign.url, file, {
          contentType,
          onProgress: setProgress,
        })

        setStage('attaching')
        await attachStatementDocument(statementId, { key: presign.key })
        setAttached(true)
      }

      setStage('submitting')
      return transitionStatement(statementId, { action: 'SUBMIT' })
    },
    meta: { skipGlobalErrorToast: true },
    onMutate: () => setError(null),
    onSuccess: (detail) => {
      setAttached(false)
      queryClient.setQueryData(queryKeys.statements.detail(statementId), detail)
      // Listas e demais consultas de extrato; o detalhe acabou de ser gravado. Sem `await`:
      // o envio já terminou, e a tela não fica em "Enviando…" esperando os refetches.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.statements.all,
        predicate: (query) =>
          !(query.queryKey[1] === 'detail' && query.queryKey[2] === statementId),
      })
      notify.success(options.resend ? 'Nota fiscal reenviada' : 'Nota fiscal enviada')
    },
    onError: (err) => {
      const normalized = normalizeError(err)
      setError(normalized.message)
      // Anexo gravado e SUBMIT falho (ou 409 de transição): o detalhe em cache precisa refletir o servidor.
      void queryClient.invalidateQueries({ queryKey: queryKeys.statements.detail(statementId) })
    },
    onSettled: () => setStage('idle'),
  })

  return {
    stage,
    progress,
    error,
    /** O arquivo está gravado no extrato, mas o `SUBMIT` ainda não passou. */
    attachedPending: attached || options.hasAttachment === true,
    /** Some com a mensagem do envio anterior quando o operador escolhe outro arquivo. */
    clearError: () => setError(null),
    isPending: mutation.isPending,
    upload: (file: File) => {
      const validation = validateStatementAttachment(file)
      if (!validation.ok) {
        setError(validation.message)
        return
      }
      mutation.mutate({ upload: { file, contentType: validation.contentType } })
    },
    retrySubmit: () => mutation.mutate({ upload: null }),
  }
}
