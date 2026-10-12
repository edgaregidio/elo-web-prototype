import { apiRequest } from '../../../lib/api/api-client'
import { uploadError } from '../../../lib/errors'

export type UploadKind = 'EXCEPTION_EVIDENCE' | 'STATEMENT_ATTACHMENT'

export interface PresignUploadInput {
  kind: UploadKind
  contentType: string
  sizeBytes: number
  /** Obrigatório (e só usado) para `kind: 'STATEMENT_ATTACHMENT'` (PP-64/PP-67). */
  statementId?: string
}

export interface PresignResult {
  key: string
  url: string
  expiresAt: string
}

export function presignUpload(input: PresignUploadInput): Promise<PresignResult> {
  return apiRequest<PresignResult>('/uploads/presign', {
    op: 'upload.presign',
    method: 'POST',
    body: input,
  })
}

export async function uploadFileToPresignedUrl(url: string, file: File): Promise<void> {
  let response: Response

  try {
    response = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type,
      },
      body: file,
    })
  } catch (error) {
    throw uploadError('upload.put', {
      technicalMessage: error instanceof Error ? `${error.name}: ${error.message}` : 'falha no PUT',
      cause: error,
    })
  }

  if (!response.ok) {
    // Tipicamente URL assinada expirada (403). O status entra na mensagem
    // técnica, não na que o usuário lê.
    throw uploadError('upload.put', {
      status: response.status,
      technicalMessage: `PUT no storage respondeu ${response.status}`,
    })
  }
}
