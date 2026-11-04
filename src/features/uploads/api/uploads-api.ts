import { apiRequest } from '../../../lib/api/api-client'
import { uploadError } from '../../../lib/errors'

export type UploadKind = 'EXCEPTION_EVIDENCE' | 'STATEMENT_ATTACHMENT' | 'USER_AVATAR'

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

/**
 * PP-736. `POST /uploads/avatar/presign`: a API fixa o `kind` em `USER_AVATAR`
 * (jpeg/png/webp, até 2 MiB) e o prefixo da chave é o do próprio usuário.
 */
export function presignAvatarUpload(input: {
  contentType: string
  sizeBytes: number
}): Promise<PresignResult> {
  return apiRequest<PresignResult>('/uploads/avatar/presign', {
    op: 'upload.avatarPresign',
    method: 'POST',
    body: input,
  })
}

export interface UploadToPresignedUrlOptions {
  /**
   * O `Content-Type` do PUT. Tem de ser o MESMO do presign: sem isto usa
   * `file.type`, que o navegador deixa vazio em alguns arquivos.
   */
  contentType?: string
  /**
   * Percentual (0–100) já enviado. Com ele o PUT sai por `XMLHttpRequest`, o
   * único que expõe `upload.onprogress`; sem ele continua em `fetch`.
   */
  onProgress?: (percent: number) => void
}

export async function uploadFileToPresignedUrl(
  url: string,
  file: File,
  options: UploadToPresignedUrlOptions = {},
): Promise<void> {
  const contentType = options.contentType ?? file.type
  if (options.onProgress) return putWithProgress(url, file, contentType, options.onProgress)

  let response: Response

  try {
    response = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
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

function putWithProgress(
  url: string,
  file: File,
  contentType: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total === 0) return
      onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100)
        resolve()
        return
      }
      reject(
        uploadError('upload.put', {
          status: xhr.status,
          technicalMessage: `PUT no storage respondeu ${xhr.status}`,
        }),
      )
    }
    const fail = (technicalMessage: string) => () =>
      reject(uploadError('upload.put', { technicalMessage }))
    xhr.onerror = fail('falha de rede no PUT')
    xhr.onabort = fail('PUT cancelado')
    xhr.ontimeout = fail('PUT expirou')
    xhr.send(file)
  })
}
