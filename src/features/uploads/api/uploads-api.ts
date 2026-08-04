import { apiRequest } from '../../../lib/api/api-client'

export type UploadKind = 'EXCEPTION_EVIDENCE' | 'STATEMENT_ATTACHMENT'

export interface PresignUploadInput {
  kind: UploadKind
  contentType: string
  sizeBytes: number
}

export interface PresignResult {
  key: string
  url: string
  expiresAt: string
}

export function presignUpload(input: PresignUploadInput): Promise<PresignResult> {
  return apiRequest<PresignResult>('/uploads/presign', {
    method: 'POST',
    body: input,
  })
}

export async function uploadFileToPresignedUrl(url: string, file: File): Promise<void> {
  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type,
    },
    body: file,
  })

  if (!response.ok) {
    throw new Error(`Falha ao enviar o arquivo (${response.status})`)
  }
}
