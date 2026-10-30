/**
 * Regras da nota fiscal do extrato (PP-575), portadas de `src/constants/upload.ts`
 * do App. A allow-list de verdade é a do servidor (`upload-kinds.ts`); esta cópia
 * existe para recusar ANTES do presign, com mensagem própria.
 */
export const STATEMENT_ATTACHMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const

export type StatementAttachmentType = (typeof STATEMENT_ATTACHMENT_TYPES)[number]

export const STATEMENT_ATTACHMENT_ACCEPT = STATEMENT_ATTACHMENT_TYPES.join(',')

/** 10 MiB. */
export const STATEMENT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024

const TYPE_BY_EXTENSION: Record<string, StatementAttachmentType> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

export const ATTACHMENT_EMPTY_MESSAGE = 'O arquivo está vazio. Escolha outro arquivo.'
export const ATTACHMENT_TYPE_MESSAGE = 'Formato não aceito. Envie um PDF, JPG, PNG ou WEBP.'
export const ATTACHMENT_SIZE_MESSAGE = 'O arquivo passa de 10 MB. Envie um arquivo menor.'

/** O tipo do arquivo: `file.type`, ou a extensão quando o navegador o deixa vazio ou genérico. */
export function resolveAttachmentContentType(file: File): string {
  if (file.type && file.type !== 'application/octet-stream') return file.type
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return TYPE_BY_EXTENSION[extension] ?? ''
}

export type AttachmentValidation =
  { ok: true; contentType: StatementAttachmentType } | { ok: false; message: string }

/** Vazio, tipo fora da lista e acima de 10 MiB são recusados — nessa ordem. */
export function validateStatementAttachment(file: File): AttachmentValidation {
  if (file.size === 0) return { ok: false, message: ATTACHMENT_EMPTY_MESSAGE }
  const contentType = resolveAttachmentContentType(file)
  if (!(STATEMENT_ATTACHMENT_TYPES as readonly string[]).includes(contentType)) {
    return { ok: false, message: ATTACHMENT_TYPE_MESSAGE }
  }
  if (file.size > STATEMENT_ATTACHMENT_MAX_BYTES) {
    return { ok: false, message: ATTACHMENT_SIZE_MESSAGE }
  }
  return { ok: true, contentType: contentType as StatementAttachmentType }
}
